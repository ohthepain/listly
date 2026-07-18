import type { CalendarBlock } from '../../generated/prisma/client'
import type { DateBlock } from '../types/api'
import { toDateOnlyString } from '../lib/timeline'

export * from '../lib/timeline'

export function toDateBlock(block: CalendarBlock): DateBlock {
  return {
    id: block.id,
    startDate: toDateOnlyString(block.startDate),
    endDate: toDateOnlyString(block.endDate),
    available: block.available,
    price: block.price,
  }
}
