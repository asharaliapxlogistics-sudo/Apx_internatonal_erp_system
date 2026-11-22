"""AWBs get a nature (WPX parcel / DOX documents), separate from the service

Excel imports used to put the sheet's WPX/DOX column into `service` and the real
service (column H, e.g. SKYNET / FEDEX) into `carrier`. Those imported AWBs are
corrected here: WPX/DOX moves to `nature`, and column H becomes the service.

Revision ID: e6f3a9b25d71
Revises: d5e2f8a14c90
Create Date: 2026-11-22 14:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'e6f3a9b25d71'
down_revision: Union[str, Sequence[str], None] = 'd5e2f8a14c90'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('awbs', sa.Column('nature', sa.String(10), nullable=False, server_default='WPX'))
    op.execute(
        "UPDATE awbs SET nature = UPPER(service), service = carrier "
        "WHERE import_file <> '' AND UPPER(service) IN ('WPX', 'DOX') AND carrier <> ''"
    )
    # No column H on the sheet: keep the nature, leave the service blank to fill in.
    op.execute(
        "UPDATE awbs SET nature = UPPER(service), service = '' "
        "WHERE import_file <> '' AND UPPER(service) IN ('WPX', 'DOX')"
    )


def downgrade() -> None:
    op.execute(
        "UPDATE awbs SET service = nature WHERE import_file <> '' AND service = carrier"
    )
    op.drop_column('awbs', 'nature')
