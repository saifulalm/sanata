-- Menambahkan nilai enum baru untuk kanal media sosial opensource.
-- Dipisah dari migrasi tabel karena PostgreSQL tidak mengizinkan memakai nilai
-- enum yang baru ditambahkan pada migrasi yang sama.

-- CreateEnum
CREATE TYPE "SocialPlatform" AS ENUM ('INSTAGRAM', 'THREADS', 'FACEBOOK');

-- CreateEnum
CREATE TYPE "SocialSessionStatus" AS ENUM ('DISCONNECTED', 'CONNECTED', 'ERROR');

-- AlterEnum
ALTER TYPE "BroadcastChannel" ADD VALUE 'THREADS';

-- AlterEnum
ALTER TYPE "BroadcastProvider" ADD VALUE 'INSTAGRAM_PRIVATE_API';

-- AlterEnum
ALTER TYPE "BroadcastProvider" ADD VALUE 'THREADS_API';
