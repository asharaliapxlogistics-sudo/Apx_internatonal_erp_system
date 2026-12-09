"""Import customers from an Excel sheet: each row becomes a customer account.

Columns are found by their heading (any order), e.g. Customer Code, Type, Company Name, Contact Person,
Phone, Email, Address, City, Zip Code, Country, NTN, STRN, CNIC, Notes. Only Company Name, Phone and City
are needed. The template endpoint gives a ready sheet with these headings.
"""

import re
from io import BytesIO

from fastapi import APIRouter, HTTPException, Response, UploadFile, status
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from pydantic import Field, ValidationError
from sqlalchemy import select

from app.deps import DbSession, StaffUser
from app.models import Customer
from app.schemas.common import CamelModel
from app.schemas.customer import CustomerIn
from app.services.audit import record
from app.services.numbers import account_no, next_number

router = APIRouter(prefix="/api/customer-import", tags=["customers"])

MAX_ROWS = 5000
MAX_BYTES = 10 * 1024 * 1024
HEADER_SEARCH_ROWS = 15  # the heading row may sit under a title or a blank row

# Field -> headings it is recognised by (compared lower-case, letters and digits only).
HEADINGS = {
    "customer_code": ("customercode", "custcode", "code", "customerid", "custid", "clientcode", "accountcode", "customerno", "custno"),
    "type": ("type", "customertype", "category"),
    "name": ("companyname", "customername", "name", "company", "customer", "clientname", "client", "businessname"),
    "contact_person": ("contactperson", "contactname", "contact", "person"),
    "phone": ("phone", "phoneno", "phonenumber", "mobile", "mobileno", "mobilenumber", "cell", "cellno", "contactno", "contactnumber", "tel", "telephone"),
    "email": ("email", "emailaddress", "mail"),
    "address": ("address", "streetaddress", "fulladdress"),
    "city": ("city", "town"),
    "zip": ("zip", "zipcode", "postalcode", "postcode"),
    "country": ("country",),
    "ntn": ("ntn", "ntnno", "ntnnumber"),
    "strn": ("strn", "strnno", "salestaxno", "salestaxnumber"),
    "cnic": ("cnic", "cnicno", "cnicnumber"),
    "notes": ("notes", "note", "remarks", "remark", "comments"),
}
LABELS = {
    "customer_code": "Customer code", "type": "Type", "name": "Company name", "contact_person": "Contact person",
    "phone": "Phone", "email": "Email", "address": "Address", "city": "City", "zip": "Zip code", "country": "Country",
    "ntn": "NTN", "strn": "STRN", "cnic": "CNIC", "notes": "Notes",
}
TEMPLATE_HEADINGS = list(LABELS.values())
TYPES = {"corporate": "Corporate", "ecommerce": "E-commerce", "walkin": "Walk-in"}


class ImportRow(CamelModel):
    sheet: str = ""
    row: int = 0
    customer_code: str = Field(default="", max_length=255)
    type: str = Field(default="", max_length=60)
    name: str = Field(default="", max_length=500)
    contact_person: str = Field(default="", max_length=500)
    phone: str = Field(default="", max_length=255)
    email: str = Field(default="", max_length=500)
    address: str = Field(default="", max_length=1000)
    city: str = Field(default="", max_length=255)
    zip: str = Field(default="", max_length=60)
    country: str = Field(default="", max_length=255)
    ntn: str = Field(default="", max_length=60)
    strn: str = Field(default="", max_length=60)
    cnic: str = Field(default="", max_length=60)
    notes: str = Field(default="", max_length=5000)
    errors: list[str] = []
    warnings: list[str] = []


class PreviewOut(CamelModel):
    file_name: str
    columns: list[str]  # the headings that were recognised
    rows: list[ImportRow]


class CommitIn(CamelModel):
    file_name: str = Field(default="", max_length=190)
    rows: list[ImportRow] = Field(min_length=1, max_length=MAX_ROWS)


class CommitOut(CamelModel):
    created: list[str]  # account numbers
    skipped: list[str]  # why each row was left out


def text(v) -> str:
    if v is None:
        return ""
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    return " ".join(str(v).split())


def key(heading) -> str:
    return re.sub(r"[^a-z0-9]", "", text(heading).lower())


def find_columns(cells: list) -> dict[str, int]:
    """Field -> column position, when this row looks like the heading row."""
    found: dict[str, int] = {}
    for i, cell in enumerate(cells):
        k = key(cell)
        for field, names in HEADINGS.items():
            if field not in found and k in names:
                found[field] = i
                break
    return found if "name" in found and len(found) >= 2 else {}


def phone_text(v) -> str:
    """Excel drops the leading 0 of numbers typed as numbers: 3001234567 -> 03001234567."""
    s = text(v)
    if isinstance(v, (int, float)) and re.fullmatch(r"[1-9]\d{8,10}", s):
        return "0" + s
    return s


def customer_type(v: str) -> str | None:
    if not v:
        return "Corporate"
    return TYPES.get(re.sub(r"[^a-z]", "", v.lower()))


def to_customer(r: ImportRow) -> tuple[CustomerIn | None, list[str]]:
    """The row as a customer, checked with the same rules as the Add Customer form."""
    kind = customer_type(r.type)
    if kind is None:
        return None, [f'Type must be Corporate, E-commerce or Walk-in, not "{r.type}".']
    data = {f: getattr(r, f) for f in LABELS if f != "type"}
    data["type"] = kind
    data["country"] = data["country"] or "Pakistan"
    try:
        return CustomerIn.model_validate(data), []
    except ValidationError as e:
        errors = []
        for err in e.errors():
            field = err["loc"][0] if err["loc"] else ""
            msg = str(err["msg"]).removeprefix("Value error, ")
            if err["type"] == "string_too_short" or (field in data and data[field] == ""):
                msg = "is missing."
            elif err["type"] == "string_too_long":
                msg = f"is too long (max {err['ctx']['max_length']} characters)."
            label = LABELS.get(field, "")
            errors.append(f"{label} {msg}" if label and not msg.startswith(label) and msg[:1].islower() else msg)
        return None, errors


def check_row(r: ImportRow, db: DbSession, codes: dict[str, Customer], names: dict[str, Customer],
              seen_codes: set[str], seen_names: set[str]) -> CustomerIn | None:
    """Fills errors and warnings. Rows with errors are not imported."""
    customer, r.errors = to_customer(r)
    r.warnings = []
    code = " ".join(r.customer_code.split()).lower()
    if code:
        if code in seen_codes:
            r.errors.append("Same customer code appears earlier in this file.")
        elif code in codes:
            c = codes[code]
            r.errors.append(f"Customer code already exists: {c.account_no} {c.name}.")
        seen_codes.add(code)

    name = r.name.strip().lower()
    if name:
        existing = names.get(name)
        if existing and not code:
            r.errors.append(f"Already in the system: {existing.account_no} {existing.name}. Add a customer code to import it as a new customer.")
        elif existing:
            r.warnings.append(f"A customer with this name already exists ({existing.account_no}).")
        elif name in seen_names:
            r.warnings.append("Same company name appears earlier in this file.")
        seen_names.add(name)
    return None if r.errors else customer


def lookups(db: DbSession) -> tuple[dict[str, Customer], dict[str, Customer]]:
    all_customers = list(db.scalars(select(Customer)))
    codes = {c.customer_code.strip().lower(): c for c in all_customers if c.customer_code.strip()}
    names = {c.name.strip().lower(): c for c in all_customers}
    return codes, names


@router.get("/template")
def template(_: StaffUser):
    """An empty sheet with the headings the import understands, plus one example row."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Customers"
    ws.append(TEMPLATE_HEADINGS)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0F766E")
    ws.append(["C-0001", "Corporate", "Raheel Leather", "Raheel Ahmed", "0300-1234567", "info@example.com",
               "Plot 12, Korangi Industrial Area", "Karachi", "74900", "Pakistan", "1234567-8", "", "", ""])
    for col in range(1, len(TEMPLATE_HEADINGS) + 1):
        for row in (2, 3):
            ws.cell(row, col).number_format = "@"  # text, so phone numbers keep their leading 0
    for col, width in zip("ABCDEFGHIJKLMN", (14, 12, 28, 20, 16, 26, 36, 14, 10, 12, 14, 16, 18, 24)):
        ws.column_dimensions[col].width = width
    ws.freeze_panes = "A2"
    buf = BytesIO()
    wb.save(buf)
    return Response(
        buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="customers-import-template.xlsx"'},
    )


@router.post("/preview", response_model=PreviewOut)
async def preview(file: UploadFile, _: StaffUser, db: DbSession):
    """Reads the sheet and shows what would be imported. Nothing is saved."""
    name = file.filename or "customers.xlsx"
    if not name.lower().endswith((".xlsx", ".xlsm")):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Upload an Excel file (.xlsx). Old .xls files: open in Excel and Save As .xlsx.")
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "File is too large (max 10 MB).")
    try:
        wb = load_workbook(BytesIO(data), read_only=True, data_only=True)
    except Exception:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Could not read this file. Make sure it is a valid .xlsx Excel file.")

    codes, names = lookups(db)
    seen_codes: set[str] = set()
    seen_names: set[str] = set()
    rows: list[ImportRow] = []
    recognised: list[str] = []
    for ws in wb.worksheets:
        columns: dict[str, int] = {}
        for n, values in enumerate(ws.iter_rows(values_only=True), start=1):
            cells = list(values)
            if not columns:
                if n > HEADER_SEARCH_ROWS:
                    break  # no heading row on this sheet
                columns = find_columns(cells)
                if columns and not recognised:
                    recognised = [LABELS[f] for f in sorted(columns, key=columns.get)]
                continue
            if all(text(c) == "" for c in cells):
                continue
            get = lambda f: cells[columns[f]] if f in columns and columns[f] < len(cells) else None  # noqa: E731
            r = ImportRow(sheet=ws.title, row=n, phone=phone_text(get("phone")),
                          **{f: text(get(f)) for f in LABELS if f != "phone"})
            check_row(r, db, codes, names, seen_codes, seen_names)
            rows.append(r)
            if len(rows) > MAX_ROWS:
                raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Too many rows (max {MAX_ROWS} per file).")
    wb.close()
    if not recognised:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Heading row not found. The sheet needs headings such as Company Name, Phone and City. Download the template to see them.",
        )
    if not rows:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "No customer rows found under the headings.")
    return PreviewOut(file_name=name, columns=recognised, rows=rows)


@router.post("/commit", response_model=CommitOut)
def commit(body: CommitIn, user: StaffUser, db: DbSession):
    """Saves the previewed rows as customers. Rows are checked again; rows with problems are skipped."""
    codes, names = lookups(db)
    seen_codes: set[str] = set()
    seen_names: set[str] = set()
    created, skipped = [], []
    seq = next_number(db, "customer")
    for r in body.rows:
        customer = check_row(r, db, codes, names, seen_codes, seen_names)
        if customer is None:
            label = f"{r.sheet} row {r.row}" if r.sheet else f"Row {r.row}"
            skipped.append(f"{label} ({r.name or 'no name'}): {' '.join(r.errors)}")
            continue
        data = {k: v.strip() if isinstance(v, str) else v for k, v in customer.model_dump().items()}
        db.add(Customer(**data, account_seq=seq, account_no=account_no(seq)))
        created.append(account_no(seq))
        seq += 1
    file_name = body.file_name.strip() or "Excel import"
    if created:
        db.flush()
        record(db, user, "customer.import", "customer", created[0],
               f"Imported {len(created)} customers from {file_name} ({created[0]} to {created[-1]}), {len(skipped)} rows skipped")
    db.commit()
    return CommitOut(created=created, skipped=skipped)
