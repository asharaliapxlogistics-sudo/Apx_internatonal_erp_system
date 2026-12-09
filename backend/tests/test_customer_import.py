from io import BytesIO

from openpyxl import Workbook, load_workbook

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def sheet_bytes(rows):
    wb = Workbook()
    ws = wb.active
    for r in rows:
        ws.append(r)
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()


def upload(client, headers, rows, name="customers.xlsx"):
    return client.post("/api/customer-import/preview", headers=headers, files={"file": (name, sheet_bytes(rows), XLSX)})


def test_customer_code_on_form(client, staff):
    base = {"name": "Raheel Leather", "phone": "0300-1234567", "city": "Karachi"}
    a = client.post("/api/customers", headers=staff, json={**base, "customerCode": " C-001 "})
    assert a.status_code == 201, a.text
    assert a.json()["customerCode"] == "C-001"
    dup = client.post("/api/customers", headers=staff, json={**base, "name": "Other Co", "customerCode": "c-001"})
    assert dup.status_code == 409 and "C-001" in dup.json()["detail"]
    # Saving the same customer with its own code is fine; blank codes never clash.
    same = client.put(f"/api/customers/{a.json()['id']}", headers=staff, json={**base, "customerCode": "C-001"})
    assert same.status_code == 200, same.text
    for name in ("One Co", "Two Co"):
        assert client.post("/api/customers", headers=staff, json={**base, "name": name}).status_code == 201
    found = client.get("/api/customers", headers=staff, params={"q": "C-001"}).json()
    assert [c["name"] for c in found] == ["Raheel Leather"]


def test_import_preview_and_commit(client, staff):
    client.post("/api/customers", headers=staff, json={"name": "Old Customer", "phone": "0300-1234567", "city": "Lahore",
                                                       "customerCode": "OLD-1"})
    res = upload(client, staff, [
        ["Customer List"],  # title row above the headings
        ["Cust Code", "Company Name", "Mobile", "City", "Type", "Email", "Country"],
        ["C-10", "Raheel Leather", 3001234567, "Karachi", "corporate", "INFO@RAHEEL.PK", ""],  # leading 0 lost in Excel
        ["C-11", "Ali Walkin", "0321-7654321", "Lahore", "walk in", "", "Pakistan"],
        ["C-10", "Repeat Code", "0300-1111111", "Karachi", "", "", ""],
        ["OLD-1", "New Name", "0300-1111111", "Karachi", "", "", ""],
        ["", "Old Customer", "0300-1111111", "Lahore", "", "", ""],
        ["C-12", "", "abc", "", "Retail", "", ""],
        [None, None, None, None, None, None, None],
    ])
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["columns"][:4] == ["Customer code", "Company name", "Phone", "City"]
    rows = body["rows"]
    assert [r["row"] for r in rows] == [3, 4, 5, 6, 7, 8]
    ok, walkin, repeat, used, existing, bad = rows
    assert ok["errors"] == [] and ok["phone"] == "03001234567"
    assert walkin["errors"] == []
    assert "earlier in this file" in repeat["errors"][0]
    assert "already exists" in used["errors"][0]
    assert "Already in the system" in existing["errors"][0]
    assert "Type must be" in bad["errors"][0]

    out = client.post("/api/customer-import/commit", headers=staff, json={"fileName": "customers.xlsx", "rows": rows})
    assert out.status_code == 200, out.text
    assert len(out.json()["created"]) == 2 and len(out.json()["skipped"]) == 4
    saved = {c["customerCode"]: c for c in client.get("/api/customers", headers=staff).json()}
    assert saved["C-10"]["email"] == "info@raheel.pk" and saved["C-10"]["type"] == "Corporate"
    assert saved["C-11"]["type"] == "Walk-in" and saved["C-11"]["country"] == "Pakistan"

    # Importing the same sheet again adds nothing.
    again = client.post("/api/customer-import/commit", headers=staff, json={"fileName": "customers.xlsx", "rows": rows})
    assert again.json()["created"] == []


def test_import_needs_headings(client, staff):
    res = upload(client, staff, [["Raheel Leather", "0300-1234567", "Karachi"]])
    assert res.status_code == 400 and "Heading row" in res.json()["detail"]


def test_template(client, staff):
    res = client.get("/api/customer-import/template", headers=staff)
    assert res.status_code == 200
    ws = load_workbook(BytesIO(res.content)).active
    assert ws["A1"].value == "Customer code" and ws["C1"].value == "Company name"
    # The template's own example row imports cleanly.
    preview = client.post("/api/customer-import/preview", headers=staff, files={"file": ("t.xlsx", res.content, XLSX)})
    assert preview.status_code == 200, preview.text
    assert preview.json()["rows"][0]["errors"] == []
