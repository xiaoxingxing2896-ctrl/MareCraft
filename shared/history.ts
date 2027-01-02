export const HISTORY_PAGE_SIZE = 12
export const HISTORY_MAX_FILES = 12

export interface HistoryPhoto {
  id: string
  name: string
  width: number
  height: number
}
export interface HistoryPost {
  id: number
  title: string
  body: string
  authorId: number
  author: string
  avatar: string
  createdAt: string
  updatedAt: string | null
  revision: number
  images: HistoryPhoto[]
}
export interface HistoryPage {
  items: HistoryPost[]
  total: number
  more: boolean
}
