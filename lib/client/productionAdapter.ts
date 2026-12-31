import type { DogDocument } from '@/models/Dog'
import { request } from './api'

export interface CaseListPage {
  items: DogDocument[]
  total: number
  page: number
  pages: number
}

export interface ProductionDataAdapter {
  listCases(queryString: string): Promise<CaseListPage>
  getCase(id: string): Promise<DogDocument>
}

export const productionDataAdapter: ProductionDataAdapter = {
  listCases: queryString => request<CaseListPage>(`/api/dogs?${queryString}`),
  getCase: id => request<DogDocument>(`/api/dogs/${encodeURIComponent(id)}`),
}
