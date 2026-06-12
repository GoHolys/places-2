import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";

import {
  extractMigrationColumnsByTable,
  extractMigrationConstraintNames,
  extractMigrationForeignKeysByColumn,
  extractMigrationIndexNames,
  extractMigrationTableNames,
  extractModelColumnsByTable,
  extractModelConstraintNames,
  extractModelForeignKeysByColumn,
  extractModelIndexNames,
  extractModelTableNames,
  parseDownRevisionValue,
  parseMigrationRevision,
  validateMigrationLifecycle,
  validateMigrationRevisionGraph,
  validateBackendMigrationSchema
} from "./validate-backend-migration-schema.mjs";

test("accepts model tables, constraints, indexes, and PostGIS extension committed to migrations", () => {
  const root = fixtureRoot({
    "backend/app/models.py": modelText(),
    "backend/migrations/versions/0001_initial.py": migrationText()
  });

  assert.deepEqual(validateBackendMigrationSchema({ root }), []);
});

test("rejects missing Alembic migration directory or revision files", () => {
  const missingDirectoryRoot = fixtureRoot({
    "backend/app/models.py": modelText()
  });
  assert.deepEqual(validateBackendMigrationSchema({ root: missingDirectoryRoot }), [
    "backend/migrations/versions is required."
  ]);

  const emptyDirectoryRoot = fixtureRoot({
    "backend/app/models.py": modelText(),
    "backend/migrations/versions/.keep": ""
  });
  assert.deepEqual(validateBackendMigrationSchema({ root: emptyDirectoryRoot }), [
    "backend/migrations/versions must include at least one Alembic revision."
  ]);
});

test("rejects model schema names missing from migrations", () => {
  const root = fixtureRoot({
    "backend/app/models.py": modelText(),
    "backend/migrations/versions/0001_initial.py": `
from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial"
down_revision: str | None = None

def upgrade():
    op.create_table("users")

def downgrade() -> None:
    op.drop_table("users")
`
  });

  assert.deepEqual(validateBackendMigrationSchema({ root }), [
    "Alembic migrations must include table places from backend/app/models.py.",
    "Alembic migrations must include column users.id from backend/app/models.py.",
    "Alembic migrations must include column users.role from backend/app/models.py.",
    "Alembic migrations must include database constraint places_name_ck from backend/app/models.py.",
    "Alembic migrations must include database constraint places_provider_uq from backend/app/models.py.",
    "Alembic migrations must include database constraint users_role_ck from backend/app/models.py.",
    "Alembic migrations must include database index places_name_idx from backend/app/models.py.",
    "Alembic migrations must create the postgis extension used by Geography columns."
  ]);
});

test("accepts a linear Alembic revision graph", () => {
  assert.deepEqual(
    validateMigrationRevisionGraph([
      {
        fileName: "0001_initial.py",
        text: 'revision: str = "0001_initial"\ndown_revision: str | None = None\n'
      },
      {
        fileName: "0002_add_reports.py",
        text: 'revision: str = "0002_add_reports"\ndown_revision: str | None = "0001_initial"\n'
      }
    ]),
    []
  );
});

test("rejects invalid Alembic revision graph metadata", () => {
  assert.deepEqual(
    validateMigrationRevisionGraph([
      {
        fileName: "0001_initial.py",
        text: 'revision: str = "0001_initial"\ndown_revision: str | None = None\n'
      },
      {
        fileName: "0001_duplicate.py",
        text: 'revision: str = "0001_initial"\ndown_revision: str | None = None\n'
      },
      {
        fileName: "0002_missing_parent.py",
        text: 'revision: str = "0002_missing_parent"\ndown_revision: str | None = "0000_missing"\n'
      },
      {
        fileName: "0003_missing_metadata.py",
        text: "def upgrade():\n    pass\n"
      }
    ]),
    [
      "0003_missing_metadata.py must declare a revision id.",
      "0003_missing_metadata.py must declare down_revision.",
      "Alembic revision id 0001_initial must be unique.",
      "0002_missing_parent.py down_revision 0000_missing must reference a committed Alembic revision.",
      "Alembic migrations must have a single head; found 0001_initial, 0002_missing_parent."
    ]
  );
});

test("rejects branched Alembic migration heads", () => {
  assert.deepEqual(
    validateMigrationRevisionGraph([
      {
        fileName: "0001_initial.py",
        text: 'revision: str = "0001_initial"\ndown_revision: str | None = None\n'
      },
      {
        fileName: "0002_a.py",
        text: 'revision: str = "0002_a"\ndown_revision: str | None = "0001_initial"\n'
      },
      {
        fileName: "0002_b.py",
        text: 'revision: str = "0002_b"\ndown_revision: str | None = "0001_initial"\n'
      }
    ]),
    ["Alembic migrations must have a single head; found 0002_a, 0002_b."]
  );
});

test("parses Alembic revision declarations", () => {
  assert.deepEqual(
    parseMigrationRevision({
      fileName: "0003_merge.py",
      text: `
revision = "0003_merge"
down_revision = ("0002_a", "0002_b")
`
    }),
    {
      fileName: "0003_merge.py",
      revision: "0003_merge",
      hasDownRevision: true,
      downRevisions: ["0002_a", "0002_b"]
    }
  );
  assert.deepEqual(parseDownRevisionValue("None"), []);
  assert.deepEqual(parseDownRevisionValue('["0001", "0002"]'), ["0001", "0002"]);
});

test("accepts reversible migration lifecycle functions", () => {
  assert.deepEqual(
    validateMigrationLifecycle([
      {
        fileName: "0001_initial.py",
        text: `
def upgrade() -> None:
    op.create_table("users")
    op.create_index("users_email_idx", "users", ["email"])

def downgrade() -> None:
    op.drop_index("users_email_idx", table_name="users")
    op.drop_table("users")
`
      }
    ]),
    []
  );
});

test("rejects missing or pass-only migration downgrade functions", () => {
  assert.deepEqual(
    validateMigrationLifecycle([
      {
        fileName: "0001_initial.py",
        text: `
def upgrade() -> None:
    op.create_table("users")
`
      },
      {
        fileName: "0002_add_places.py",
        text: `
def upgrade() -> None:
    op.create_table("places")

def downgrade() -> None:
    pass
`
      }
    ]),
    [
      "0001_initial.py must define downgrade().",
      "0002_add_places.py downgrade() must not be empty or pass-only."
    ]
  );
});

test("rejects downgrade functions that do not reverse created tables and indexes", () => {
  assert.deepEqual(
    validateMigrationLifecycle([
      {
        fileName: "0001_initial.py",
        text: `
def upgrade() -> None:
    op.create_table("users")
    op.create_index("users_email_idx", "users", ["email"])

def downgrade() -> None:
    raise NotImplementedError("manual rollback")
`
      }
    ]),
    [
      "0001_initial.py downgrade() must not raise instead of reverting migration steps.",
      "0001_initial.py downgrade() must drop table users created by upgrade().",
      "0001_initial.py downgrade() must drop index users_email_idx created by upgrade()."
    ]
  );
});

test("extracts model and migration schema identifiers", () => {
  assert.deepEqual(extractModelTableNames(modelText()), ["places", "users"]);
  assert.deepEqual(extractMigrationTableNames(migrationText()), ["places", "users"]);
  assert.deepEqual(mapToObject(extractModelColumnsByTable(modelText())), {
    places: ["id", "location", "metadata", "name", "owner_id"],
    users: ["id", "role"]
  });
  assert.deepEqual(mapToObject(extractMigrationColumnsByTable(migrationText())), {
    places: ["id", "location", "metadata", "name", "owner_id"],
    users: ["id", "role"]
  });
  assert.deepEqual(mapToObject(extractModelForeignKeysByColumn(modelText())), {
    "places.owner_id": ["users.id"]
  });
  assert.deepEqual(mapToObject(extractMigrationForeignKeysByColumn(migrationText())), {
    "places.owner_id": ["users.id"]
  });
  assert.deepEqual(extractModelConstraintNames(modelText()), [
    "places_name_ck",
    "places_provider_uq",
    "users_role_ck"
  ]);
  assert.deepEqual(extractMigrationConstraintNames(migrationText()), [
    "places_name_ck",
    "places_provider_uq",
    "users_role_ck"
  ]);
  assert.deepEqual(extractModelIndexNames(modelText()), ["places_name_idx"]);
  assert.deepEqual(extractMigrationIndexNames(migrationText()), ["places_name_idx"]);
});

test("rejects model columns missing from existing migration tables", () => {
  const root = fixtureRoot({
    "backend/app/models.py": modelText(),
    "backend/migrations/versions/0001_initial.py": migrationText().replace(
      '        sa.Column("metadata", sa.JSON()),\n',
      ""
    )
  });

  assert.deepEqual(validateBackendMigrationSchema({ root }), [
    "Alembic migrations must include column places.metadata from backend/app/models.py."
  ]);
});

test("rejects foreign key drift between models and migrations", () => {
  const missingForeignKeyRoot = fixtureRoot({
    "backend/app/models.py": modelText(),
    "backend/migrations/versions/0001_initial.py": migrationText().replace(
      'sa.Column("owner_id", sa.UUID(), sa.ForeignKey("users.id"))',
      'sa.Column("owner_id", sa.UUID())'
    )
  });

  assert.deepEqual(validateBackendMigrationSchema({ root: missingForeignKeyRoot }), [
    "Alembic migrations must include foreign key places.owner_id -> users.id from backend/app/models.py."
  ]);

  const unexpectedForeignKeyRoot = fixtureRoot({
    "backend/app/models.py": modelText(),
    "backend/migrations/versions/0001_initial.py": migrationText().replace(
      'sa.Column("role", sa.Text(), nullable=False)',
      'sa.Column("role", sa.Text(), sa.ForeignKey("places.id"), nullable=False)'
    )
  });

  assert.deepEqual(validateBackendMigrationSchema({ root: unexpectedForeignKeyRoot }), [
    "Alembic migrations define foreign key users.role -> places.id that is not mapped in backend/app/models.py."
  ]);
});

test("validates the repository root", () => {
  assert.deepEqual(validateBackendMigrationSchema({ root: process.cwd() }), []);
});

function fixtureRoot(files) {
  const root = mkdtempSync(join(tmpdir(), "places-backend-migration-schema-"));
  for (const [relativePath, text] of Object.entries(files)) {
    const absolutePath = join(root, relativePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, text);
  }
  return root;
}

function modelText() {
  return `
class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role in ('user', 'admin')", name="users_role_ck"),
    )
    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True)
    role: Mapped[str] = mapped_column(Text, nullable=False)

class Place(Base):
    __tablename__ = "places"
    __table_args__ = (
        UniqueConstraint("provider_primary", "provider_place_id", name="places_provider_uq"),
        CheckConstraint(
            "char_length(name) > 0",
            name="places_name_ck",
        ),
        Index("places_name_idx", "name"),
    )
    id: Mapped[UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    owner_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    location: Mapped[str] = mapped_column(Geography(geometry_type="POINT", srid=4326))
    metadata_json: Mapped[dict[str, object]] = mapped_column(
        "metadata",
        JSONB,
        nullable=False,
    )
`;
}

function migrationText() {
  return `
from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial"
down_revision: str | None = None

def upgrade():
    op.execute("create extension if not exists postgis")
    op.create_table(
        "users",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("role", sa.Text(), nullable=False),
        sa.CheckConstraint("role in ('user', 'admin')", name="users_role_ck"),
    )
    op.create_table(
        "places",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("owner_id", sa.UUID(), sa.ForeignKey("users.id")),
        sa.Column("location", sa.Text(), nullable=False),
        sa.Column("metadata", sa.JSON()),
        sa.UniqueConstraint("provider_primary", "provider_place_id", name="places_provider_uq"),
        sa.CheckConstraint(
            "char_length(name) > 0",
            name="places_name_ck",
        ),
    )
    op.create_index("places_name_idx", "places", ["name"])

def downgrade() -> None:
    op.drop_index("places_name_idx", table_name="places")
    op.drop_table("places")
    op.drop_table("users")
`;
}

function mapToObject(map) {
  return Object.fromEntries(map.entries());
}
