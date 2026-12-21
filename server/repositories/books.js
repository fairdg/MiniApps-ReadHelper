import { getDb } from '../db.js'

export async function createBook({ userId, title, sourceText, targetWords = 120 }) {
  const sql = getDb()
  const [book] = await sql`
    insert into books (user_id, title, source_text, status, target_words)
    values (${userId}, ${title}, ${sourceText}, 'processing', ${targetWords})
    returning *
  `
  return book
}

function buildReplaceChunksQueries(sql, bookId, chunks) {
  const queries = [sql`delete from chunks where book_id = ${bookId}`]

  for (let position = 0; position < chunks.length; position++) {
    const { chapter = null, content } = chunks[position]
    queries.push(sql`
      insert into chunks (book_id, position, content, chapter)
      values (${bookId}, ${position}, ${content}, ${chapter})
    `)
  }

  return queries
}

// Порции, размер порции и позиция чтения меняются одной транзакцией.
export async function saveRechunkedBook(bookId, { chunks, targetWords, nextPosition }) {
  const sql = getDb()
  await sql.transaction((tx) => {
    const queries = [
      ...buildReplaceChunksQueries(tx, bookId, chunks),
      tx`
        update books
        set target_words = ${targetWords},
            status = 'ready'
        where id = ${bookId}
      `,
    ]

    if (nextPosition != null) {
      queries.push(tx`update deliveries set next_chunk_position = ${nextPosition} where book_id = ${bookId}`)
    }

    return queries
  })
}

export async function updateTargetWords(bookId, targetWords) {
  const sql = getDb()
  await sql`update books set target_words = ${targetWords} where id = ${bookId}`
}

export async function updateTitle(bookId, title) {
  const sql = getDb()
  await sql`update books set title = ${title} where id = ${bookId}`
}

export async function markBookReady(bookId) {
  const sql = getDb()
  await sql`update books set status = 'ready' where id = ${bookId}`
}

export async function markBookFailed(bookId) {
  const sql = getDb()
  await sql`update books set status = 'failed' where id = ${bookId}`
}

export async function listBooksByUser(userId) {
  const sql = getDb()
  return sql`select * from books where user_id = ${userId} order by created_at desc`
}

export async function getBookById(bookId) {
  const sql = getDb()
  const [book] = await sql`select * from books where id = ${bookId}`
  return book ?? null
}

// chunks/deliveries удаляются каскадом (on delete cascade в схеме).
export async function deleteBook(bookId) {
  const sql = getDb()
  await sql`delete from books where id = ${bookId}`
}

export async function listBooksWithProgress(userId) {
  const sql = getDb()
  return sql`
    select
      b.id,
      b.title,
      b.status,
      b.created_at,
      coalesce(c.total, 0)::int as total_chunks,
      coalesce(d.next_chunk_position, 0)::int as read_chunks,
      coalesce(d.is_active, false) as delivery_active
    from books b
    left join (
      select book_id, count(*) as total from chunks group by book_id
    ) c on c.book_id = b.id
    left join deliveries d on d.book_id = b.id
    where b.user_id = ${userId}
    order by b.created_at desc
  `
}

export async function countActiveBooksByUser(userId) {
  const sql = getDb()
  const [result] = await sql`
    select count(*)::int as count
    from (
      select
        b.id,
        b.status,
        coalesce(c.total, 0)::int as total_chunks,
        coalesce(d.next_chunk_position, 0)::int as read_chunks
      from books b
      left join (
        select book_id, count(*) as total from chunks group by book_id
      ) c on c.book_id = b.id
      left join deliveries d on d.book_id = b.id
      where b.user_id = ${userId}
    ) books_with_progress
    where status <> 'ready'
      or total_chunks = 0
      or read_chunks < total_chunks
  `
  return result?.count ?? 0
}
