import 'dotenv/config'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../../generated/prisma/client'
import { Pool } from 'pg'

const url = process.env.DATABASE_URL
if (!url) {
  throw new Error(
    'DATABASE_URL must be set (e.g. in .env). Run `docker compose up -d` and copy .env.example.',
  )
}

const pool = new Pool({ connectionString: url })
const adapter = new PrismaPg(pool)

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

function createPrismaClient() {
  return new PrismaClient({ adapter })
}

function getPrismaClient(): PrismaClient {
  const cached = globalForPrisma.prisma
  if (cached && 'jobLogEntry' in cached) {
    return cached
  }
  const client = createPrismaClient()
  globalForPrisma.prisma = client
  return client
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrismaClient()
    const value = Reflect.get(client, prop, receiver)
    return typeof value === 'function' ? value.bind(client) : value
  },
})

export { pool }
