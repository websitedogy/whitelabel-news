-- AlterTable User: Clerk profile synchronization and soft-delete fields
ALTER TABLE "User"
  ADD COLUMN "firstName" TEXT,
  ADD COLUMN "lastName" TEXT,
  ADD COLUMN "avatarUrl" TEXT,
  ADD COLUMN "emailVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "lastSignInAt" TIMESTAMP(3),
  ADD COLUMN "deletedAt" TIMESTAMP(3);
