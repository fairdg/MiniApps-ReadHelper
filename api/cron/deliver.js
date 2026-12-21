import { getDueDeliveries } from '../../server/repositories/deliveries.js'
import { processScheduledDelivery } from '../../server/delivery.js'

export default async function handler(req, res) {
  const expectedSecret = process.env.CRON_SECRET
  if (expectedSecret && req.headers.authorization !== `Bearer ${expectedSecret}`) {
    res.status(401).end()
    return
  }

  const due = await getDueDeliveries()
  let sent = 0
  let failed = 0

  for (const delivery of due) {
    const result = await processScheduledDelivery(delivery)
    if (result.sent) sent++
    if (result.failed) failed++
  }

  res.status(200).json({ processed: due.length, sent, failed })
}
