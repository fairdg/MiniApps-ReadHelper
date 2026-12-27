// Индекс следующей порции совпадает с числом уже доставленных порций.
// Номер этой порции для пользователя начинается с единицы.
export class ReadingPosition {
  #chunkIndex

  constructor(chunkIndex) {
    this.#chunkIndex = chunkIndex
  }

  static fromChunkIndex(index) {
    return new ReadingPosition(index)
  }

  static fromUserNumber(number) {
    return new ReadingPosition(number - 1)
  }

  static fromDeliveredCount(count) {
    return new ReadingPosition(count)
  }

  toChunkIndex() {
    return this.#chunkIndex
  }

  toUserNumber() {
    return this.#chunkIndex + 1
  }

  toDeliveredCount() {
    return this.#chunkIndex
  }

  afterDelivery() {
    return new ReadingPosition(this.#chunkIndex + 1)
  }

  lastDeliveredChunkIndex() {
    return this.#chunkIndex - 1
  }
}
