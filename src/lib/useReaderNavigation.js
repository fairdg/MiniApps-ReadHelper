import { ref, computed, nextTick } from 'vue'
import { ReadingPosition } from '../../shared/readingPosition.js'

export function useReaderNavigation(chunks, deliveredCount) {
  // Группируем доставленные порции по главам, чтобы в UI они шли отдельными
  // блоками, а не сплошным текстом. chunk.chapter === null — глав не нашли,
  // тогда весь текст — одна секция без заголовка главы.
  // Секция "в процессе", только если следующая (ещё не доставленная) порция
  // принадлежит той же главе — иначе эта глава уже дочитана целиком, даже если
  // у книги в целом остались недоставленные порции из следующей главы.
  const groupedSections = computed(() => {
    const delivered = chunks.value.slice(0, deliveredCount.value)
    const sections = []

    for (const chunk of delivered) {
      const last = sections[sections.length - 1]
      if (last && last.chapter === chunk.chapter) {
        last.chunks.push(chunk)
      } else {
        sections.push({ chapter: chunk.chapter, chunks: [chunk] })
      }
    }

    const nextPosition = ReadingPosition.fromDeliveredCount(deliveredCount.value)
    const nextChunk = chunks.value[nextPosition.toChunkIndex()]

    return sections.map((section, i) => {
      const isLast = i === sections.length - 1
      const chapterContinues = isLast && nextChunk && nextChunk.chapter === section.chapter
      return { ...section, status: chapterContinues ? 'in-progress' : 'read' }
    })
  })

  // Свёрнуто по умолчанию — кроме самой последней (текущей) секции: старые
  // главы не должны загромождать экран, а то, что сейчас читается, видно сразу.
  const expandedSections = ref(new Set())

  function toggleSection(i) {
    const next = new Set(expandedSections.value)
    if (next.has(i)) next.delete(i)
    else next.add(i)
    expandedSections.value = next
  }

  // Внутри открытой главы порции тоже сворачиваются — иначе длинная глава всё
  // равно превращается в стену текста. Открыта только самая свежая порция
  // (её и так только что доставили — логично увидеть сразу), остальные — по
  // клику. Ключ — chunk.position, а не индекс: не зависит от группировки.
  const expandedPortions = ref(new Set())

  function togglePortion(position) {
    const next = new Set(expandedPortions.value)
    if (next.has(position)) next.delete(position)
    else next.add(position)
    expandedPortions.value = next
  }

  // DOM-узлы порций по их position — нужно, чтобы прокрутить к конкретной
  // порции (последней при открытии экрана, или любой по номеру из формы ниже).
  const portionEls = new Map()

  function setPortionEl(position, el) {
    if (el) portionEls.set(position, el)
    else portionEls.delete(position)
  }

  function scrollToPortion(position) {
    portionEls.get(position)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const jumpInput = ref('')
  const jumpError = ref('')

  // Раскрывает главу и саму порцию с нужным номером (они могли быть свёрнуты)
  // и прокручивает к ней — чтобы не листать вручную десятки уже прочитанных
  // порций в поисках конкретной.
  async function jumpToPortion() {
    jumpError.value = ''
    const targetPosition = ReadingPosition.fromUserNumber(Number(jumpInput.value)).toChunkIndex()

    if (!Number.isInteger(targetPosition) || targetPosition < 0 || targetPosition >= deliveredCount.value) {
      jumpError.value = `Введи номер от 1 до ${deliveredCount.value}`
      return
    }

    const sectionIndex = groupedSections.value.findIndex((section) =>
      section.chunks.some((chunk) => chunk.position === targetPosition),
    )
    if (sectionIndex !== -1) expandedSections.value = new Set(expandedSections.value).add(sectionIndex)
    expandedPortions.value = new Set(expandedPortions.value).add(targetPosition)

    await nextTick()
    scrollToPortion(targetPosition)
  }

  async function restoreNavigation() {
    expandedSections.value = new Set([groupedSections.value.length - 1])
    const position = ReadingPosition.fromDeliveredCount(deliveredCount.value)
    const lastPosition = chunks.value[position.lastDeliveredChunkIndex()]?.position
    expandedPortions.value = lastPosition != null ? new Set([lastPosition]) : new Set()

    if (lastPosition != null) {
      await nextTick()
      scrollToPortion(lastPosition)
    }
  }

  return {
    groupedSections,
    expandedSections,
    expandedPortions,
    jumpInput,
    jumpError,
    toggleSection,
    togglePortion,
    setPortionEl,
    jumpToPortion,
    restoreNavigation,
  }
}
