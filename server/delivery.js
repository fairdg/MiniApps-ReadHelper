import { getChunk, countChunks } from './repositories/chunks.js'
import {
  advanceDelivery,
  deactivateDelivery,
  claimDelivery,
  releaseDeliveryClaim,
} from './repositories/deliveries.js'
import { getBookById } from './repositories/books.js'
import { sendMessage } from './telegram.js'
import { ReadingPosition } from '../shared/readingPosition.js'

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Пользователь может читать несколько книг одновременно — без подписи
// сообщения от разных книг неотличимы в чате. Жирным — название и прогресс
// (порция N из total), сам текст экранируем отдельно: он произвольный текст
// книги, а не разметка, и не должен случайно сломать HTML-парсинг Telegram.
function buildMessage(bookTitle, position, total, content) {
  const header = `<b>${escapeHtml(bookTitle)}</b> · ${position}/${total}`
  return `${header}\n\n${escapeHtml(content)}`
}

// Отправляет следующую порцию по конкретной доставке и продвигает
// расписание. Общая логика для крона и ручного "отправить сейчас" в
// режиме разработчика — обе точки входа должны вести себя одинаково.
export async function deliverNextChunk(delivery) {
  const position = ReadingPosition.fromChunkIndex(delivery.next_chunk_position)
  const chunk = await getChunk(delivery.book_id, position.toChunkIndex())

  if (!chunk) {
    await deactivateDelivery(delivery)
    return { sent: false }
  }

  const total = await countChunks(delivery.book_id)
  const book = await getBookById(delivery.book_id)
  const message = buildMessage(book.title, position.toUserNumber(), total, chunk.content)
  await sendMessage(delivery.telegram_id, message, { parse_mode: 'HTML' })

  const nextPosition = position.afterDelivery().toChunkIndex()

  if (nextPosition >= total) {
    await deactivateDelivery(delivery, nextPosition)
  } else {
    await advanceDelivery(delivery, nextPosition)
  }

  return { sent: true }
}

// Ошибка одной доставки не должна останавливать обработку остальных.
export async function processScheduledDelivery(delivery) {
  let claimed = null
  try {
    claimed = await claimDelivery(delivery)
    if (!claimed) return { sent: false, failed: false }

    const result = await deliverNextChunk(claimed)
    return { sent: Boolean(result.sent), failed: false }
  } catch (err) {
    if (claimed) {
      await releaseDeliveryClaim(claimed).catch((releaseErr) => {
        console.error(`Delivery ${delivery.id} claim release failed:`, releaseErr)
      })
    }
    console.error(`Delivery ${delivery.id} failed:`, err)
    return { sent: false, failed: true }
  }
}
