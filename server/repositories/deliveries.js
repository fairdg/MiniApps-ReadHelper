import { getDb } from '../db.js'
import {
  createDeliverySchedule,
  updateDeliverySchedule,
  advanceDeliverySchedule,
  avoidQuietHours,
  isQuietHours,
} from '../deliverySchedule.js'

// Сохраняем прежние импорты расчётов расписания из репозитория.
export {
  intervalMinutesFromPerDay,
  notificationsPerDayFromDelivery,
  avoidQuietHours,
  isQuietHours,
  nextScheduleBase,
} from '../deliverySchedule.js'

const CLAIM_LEASE_MINUTES = 10

export function deliveryClaimUntil(now = new Date()) {
  return new Date(now.getTime() + CLAIM_LEASE_MINUTES * 60_000)
}

function withClaimMeta(delivery, previousNextSendAt, claimedUntil) {
  return {
    ...delivery,
    _claim: {
      previousNextSendAt,
      claimedUntil,
    },
  }
}

function claimGuard(delivery) {
  const previousNextSendAt = delivery._claim?.previousNextSendAt
  const claimedUntil = delivery._claim?.claimedUntil
  if (!previousNextSendAt || !claimedUntil) return null
  return { previousNextSendAt, claimedUntil }
}

export async function createDelivery(bookId, notificationsPerDay = 4, timezone) {
  const sql = getDb()
  const { notificationsPerDay: perDay, intervalMinutes, nextSendAt } = createDeliverySchedule(notificationsPerDay, timezone)
  const [delivery] = await sql`
    insert into deliveries (book_id, interval_minutes, notifications_per_day, next_send_at)
    values (${bookId}, ${intervalMinutes}, ${perDay}, ${nextSendAt})
    returning *
  `
  return delivery
}

export async function getDueDeliveries(now = new Date()) {
  const sql = getDb()
  const due = await sql`
    select d.*, b.user_id, b.title, u.telegram_id, u.timezone
    from deliveries d
    join books b on b.id = d.book_id
    join users u on u.id = b.user_id
    where d.is_active = true and d.next_send_at <= now()
  `
  return due.filter((delivery) => !isQuietHours(now, delivery.timezone))
}

export async function claimDelivery(delivery, { now = new Date(), force = false } = {}) {
  const sql = getDb()
  const previousNextSendAt = new Date(delivery.next_send_at)
  const claimedUntil = deliveryClaimUntil(now)

  const [claimed] = force
    ? await sql`
        update deliveries
        set next_send_at = ${claimedUntil}
        where id = ${delivery.id}
          and is_active = true
          and next_chunk_position = ${delivery.next_chunk_position}
          and next_send_at = ${previousNextSendAt}
        returning *
      `
    : await sql`
        update deliveries
        set next_send_at = ${claimedUntil}
        where id = ${delivery.id}
          and is_active = true
          and next_chunk_position = ${delivery.next_chunk_position}
          and next_send_at = ${previousNextSendAt}
          and next_send_at <= ${now}
        returning *
      `

  return claimed ? withClaimMeta(claimed, previousNextSendAt, claimedUntil) : null
}

export async function releaseDeliveryClaim(delivery) {
  const guard = claimGuard(delivery)
  if (!guard) return

  const sql = getDb()
  await sql`
    update deliveries
    set next_send_at = ${guard.previousNextSendAt}
    where id = ${delivery.id}
      and is_active = true
      and next_chunk_position = ${delivery.next_chunk_position}
      and next_send_at = ${guard.claimedUntil}
  `
}

export async function advanceDelivery(delivery, nextPosition, now = new Date()) {
  const sql = getDb()
  const guard = claimGuard(delivery)
  const { notificationsPerDay: perDay, intervalMinutes, nextSendAt } = advanceDeliverySchedule(
    delivery,
    guard?.previousNextSendAt,
    now,
  )

  if (guard) {
    await sql`
      update deliveries
      set next_chunk_position = ${nextPosition},
          interval_minutes = ${intervalMinutes},
          notifications_per_day = ${perDay},
          next_send_at = ${nextSendAt}
      where id = ${delivery.id}
        and next_chunk_position = ${delivery.next_chunk_position}
        and next_send_at = ${guard.claimedUntil}
    `
    return
  }

  await sql`
    update deliveries
    set next_chunk_position = ${nextPosition},
        interval_minutes = ${intervalMinutes},
        notifications_per_day = ${perDay},
        next_send_at = ${nextSendAt}
    where id = ${delivery.id}
  `
}

async function deactivateClaimedDelivery(sql, delivery, guard, nextPosition) {
  if (nextPosition == null) {
    await sql`
      update deliveries
      set is_active = false
      where id = ${delivery.id}
        and next_chunk_position = ${delivery.next_chunk_position}
        and next_send_at = ${guard.claimedUntil}
    `
  } else {
    await sql`
      update deliveries
      set is_active = false, next_chunk_position = ${nextPosition}
      where id = ${delivery.id}
        and next_chunk_position = ${delivery.next_chunk_position}
        and next_send_at = ${guard.claimedUntil}
    `
  }
}

// nextPosition необязателен: передаём его при завершении книги (последний
// чанк только что отправлен), чтобы прогресс в UI показывал "всё прочитано",
// а не застревал на предпоследней порции.
export async function deactivateDelivery(delivery, nextPosition) {
  const sql = getDb()
  const guard = claimGuard(delivery)

  if (guard) {
    await deactivateClaimedDelivery(sql, delivery, guard, nextPosition)
    return
  }

  if (nextPosition == null) {
    await sql`update deliveries set is_active = false where id = ${delivery.id}`
  } else {
    await sql`
      update deliveries
      set is_active = false, next_chunk_position = ${nextPosition}
      where id = ${delivery.id}
    `
  }
}

// После пересборки порций (смена размера) старые позиции чанков не значат то
// же самое — вызывающий пересчитывает позицию по примерному смещению в тексте
// и просто переставляет курсор, не трогая расписание/паузу/активность.
export async function setDeliveryPosition(bookId, position) {
  const sql = getDb()
  await sql`update deliveries set next_chunk_position = ${position} where book_id = ${bookId}`
}

// Перечитать книгу с начала (режим разработчика) — курсор на 0, доставка
// снова активна (даже если была на паузе/дочитана), первая порция уйдёт по
// обычному расписанию с этого момента.
export async function resetProgress(bookId, timezone) {
  const sql = getDb()
  const nextSendAt = avoidQuietHours(new Date(), timezone)
  await sql`
    update deliveries
    set next_chunk_position = 0, is_active = true, next_send_at = ${nextSendAt}
    where book_id = ${bookId}
  `
}

export async function getDeliveryForBook(bookId) {
  const sql = getDb()
  const [delivery] = await sql`select * from deliveries where book_id = ${bookId}`
  return delivery ?? null
}

// Пауза/продолжение по кнопке пользователя — использует то же поле
// is_active, что и автозавершение по прочтении. Отличить "пауза" от
// "дочитано" можно по read_chunks < total_chunks (это уже проверяется в UI).
export async function setDeliveryActive(bookId, isActive) {
  const sql = getDb()
  await sql`update deliveries set is_active = ${isActive} where book_id = ${bookId}`
}

// Меняем частоту и сразу пересчитываем ближайшую отправку от текущего
// момента — иначе пользователь меняет настройку, а уже запланированная
// доставка остаётся по старому расписанию до следующего шага.
export async function updateDeliveryInterval(bookId, notificationsPerDay, timezone) {
  const sql = getDb()
  const { notificationsPerDay: perDay, intervalMinutes, nextSendAt } = updateDeliverySchedule(notificationsPerDay, timezone)
  await sql`
    update deliveries
    set interval_minutes = ${intervalMinutes},
        notifications_per_day = ${perDay},
        next_send_at = ${nextSendAt}
    where book_id = ${bookId}
  `
}
