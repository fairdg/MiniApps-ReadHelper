import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  intervalMinutesFromPerDay,
  notificationsPerDayFromDelivery,
  isQuietHours,
  avoidQuietHours,
  nextScheduleBase,
  createDeliverySchedule,
  updateDeliverySchedule,
  advanceDeliverySchedule,
} from '../server/deliverySchedule.js'
import * as deliveries from '../server/repositories/deliveries.js'

describe('deliverySchedule compatibility', () => {
  test('keeps the existing repository exports pointing to the extracted functions', () => {
    for (const [name, fn] of Object.entries({
      intervalMinutesFromPerDay,
      notificationsPerDayFromDelivery,
      isQuietHours,
      avoidQuietHours,
      nextScheduleBase,
    })) {
      assert.equal(deliveries[name], fn)
    }
  })
})

describe('createDeliverySchedule', () => {
  test('starts immediately during the day and normalizes the frequency', () => {
    const now = new Date('2026-01-15T12:00:00Z')
    const schedule = createDeliverySchedule(100, 'UTC', now)

    assert.equal(schedule.notificationsPerDay, 14)
    assert.equal(schedule.intervalMinutes, 64)
    assert.equal(schedule.nextSendAt, now)
  })

  test('moves a nighttime start to the next morning in the user timezone', () => {
    const now = new Date('2026-01-15T16:00:00Z') // 23:00 in Tomsk.
    const schedule = createDeliverySchedule(undefined, 'Asia/Tomsk', now)

    assert.equal(schedule.notificationsPerDay, 4)
    assert.equal(schedule.intervalMinutes, 225)
    assert.equal(schedule.nextSendAt.toISOString(), '2026-01-16T01:00:00.000Z')
    assert.equal(now.toISOString(), '2026-01-15T16:00:00.000Z')
  })
})

describe('updateDeliverySchedule', () => {
  test('waits a full interval from now after a frequency change', () => {
    const now = new Date('2026-01-15T12:00:00Z')
    const schedule = updateDeliverySchedule(4, 'UTC', now)

    assert.equal(schedule.notificationsPerDay, 4)
    assert.equal(schedule.intervalMinutes, 225)
    assert.equal(schedule.nextSendAt.toISOString(), '2026-01-15T15:45:00.000Z')
  })

  test('shifts a next send inside quiet hours and treats a null timezone as UTC', () => {
    const now = new Date('2026-01-15T22:00:00Z')
    const schedule = updateDeliverySchedule(4, null, now)

    assert.equal(schedule.nextSendAt.toISOString(), '2026-01-16T08:00:00.000Z')
  })
})

describe('advanceDeliverySchedule', () => {
  test('keeps legacy settings readable and uses the time before claiming', () => {
    const delivery = {
      interval_minutes: 360,
      notifications_per_day: null,
      next_send_at: '2026-01-15T10:10:00Z',
      timezone: 'UTC',
    }
    const schedule = advanceDeliverySchedule(
      delivery,
      new Date('2026-01-15T10:00:00Z'),
      new Date('2026-01-15T10:15:00Z'),
    )

    assert.equal(schedule.notificationsPerDay, 4)
    assert.equal(schedule.intervalMinutes, 225)
    assert.equal(schedule.nextSendAt.toISOString(), '2026-01-15T13:45:00.000Z')
    assert.equal(delivery.next_send_at, '2026-01-15T10:10:00Z')
  })

  test('uses the saved send time when no claim time is provided', () => {
    const schedule = advanceDeliverySchedule(
      { notifications_per_day: 6, next_send_at: '2026-01-15T10:00:00Z', timezone: 'UTC' },
      undefined,
      new Date('2026-01-15T10:05:00Z'),
    )

    assert.equal(schedule.intervalMinutes, 150)
    assert.equal(schedule.nextSendAt.toISOString(), '2026-01-15T12:30:00.000Z')
  })

  test('only restarts from now when the delay exceeds a full interval', () => {
    const delivery = { notifications_per_day: 4, next_send_at: '2026-01-15T10:00:00Z', timezone: 'UTC' }
    const onBoundary = advanceDeliverySchedule(delivery, undefined, new Date('2026-01-15T13:45:00Z'))
    const pastBoundary = advanceDeliverySchedule(delivery, undefined, new Date('2026-01-15T13:45:00.001Z'))

    assert.equal(onBoundary.nextSendAt.toISOString(), '2026-01-15T13:45:00.000Z')
    assert.equal(pastBoundary.nextSendAt.toISOString(), '2026-01-15T17:30:00.001Z')
  })

  test('uses now for a missing or invalid saved send time', () => {
    const now = new Date('2026-01-15T12:00:00Z')
    for (const next_send_at of [undefined, 'invalid']) {
      const schedule = advanceDeliverySchedule({ next_send_at, timezone: 'UTC' }, undefined, now)
      assert.equal(schedule.nextSendAt.toISOString(), '2026-01-15T15:45:00.000Z')
    }
  })
})
