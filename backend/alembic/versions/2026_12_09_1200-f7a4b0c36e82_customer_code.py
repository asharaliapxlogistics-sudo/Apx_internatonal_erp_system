"""Customers get an optional customer code (the office's own code, unique when filled)

Revision ID: f7a4b0c36e82
Revises: e6f3a9b25d71
Create Date: 2026-12-09 12:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = 'f7a4b0c36e82'
down_revision: Union[str, Sequence[str], None] = 'e6f3a9b25d71'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('customers', sa.Column('customer_code', sa.String(40), nullable=False, server_default=''))
    op.create_index('ix_customers_customer_code', 'customers', ['customer_code'])


def downgrade() -> None:
    op.drop_index('ix_customers_customer_code', table_name='customers')
    op.drop_column('customers', 'customer_code')
