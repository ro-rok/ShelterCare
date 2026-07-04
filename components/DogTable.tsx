'use client'
import { useRouter } from 'next/navigation'
import dayjs from 'dayjs'
import type { DogDocument } from '@/models/Dog'

export default function DogTable({ items, onView, onEdit, caseType }: { items: DogDocument[], onView: (id: string) => void, onEdit: (id: string) => void, onDelete?: (id: string) => void, caseType?: 'ipd-opd' | 'abc' }) {
  const router = useRouter()
  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'High': return 'text-red-600 bg-red-50 dark:text-red-400 dark:bg-red-900/30'
      case 'Moderate': return 'text-yellow-600 bg-yellow-50 dark:text-yellow-400 dark:bg-yellow-900/30'
      case 'Low': return 'text-green-600 bg-green-50 dark:text-green-400 dark:bg-green-900/30'
      default: return 'text-gray-600 bg-gray-50 dark:text-gray-400 dark:bg-gray-900/30'
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead className="bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-800 dark:to-gray-900">
            <tr className="text-left">
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Name</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Age</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Gender</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Severity</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Condition</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Pickup</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Reporter</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Vaccination</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Blood Test</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Status</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Admission</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Surgery</th>
              <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Release</th>
              {caseType !== 'abc' && (
                <th className="px-2 py-2 font-semibold text-gray-900 dark:text-gray-100">Last Drip</th>
              )}
              <th className="px-2 py-2 text-right font-semibold text-gray-900 dark:text-gray-100">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
            {items.map((d, index) => (
              <tr key={String(d._id)} onClick={() => router.push(`/dogs/${String(d._id)}`)} className={`hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors duration-150 ${index % 2 === 0 ? 'bg-white dark:bg-gray-900' : 'bg-gray-100 dark:bg-gray-800'} cursor-pointer`}>
                <td className="px-2 py-2">
                  <div className="font-medium text-gray-900 dark:text-gray-100">{d.name}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{d.identificationMark || 'No mark'}</div>
                </td>
                <td className="px-2 py-2 text-gray-600 dark:text-gray-300">
                  {d.age || '—'}
                </td>
                <td className="px-2 py-2 text-gray-600 dark:text-gray-300">
                  {d.gender ? d.gender.charAt(0).toUpperCase() + d.gender.slice(1) : '—'}
                </td>
                <td className="px-2 py-2">
                  <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${getSeverityColor(d.severity || 'Low')}`}>
                    {d.severity}
                  </span>
                </td>
                <td className="px-2 py-2">
                  <div className="flex flex-wrap gap-1 max-w-32">
                    {(d.generalCondition || []).slice(0, 2).map((c: string) => (
                      <span key={c} className="px-1 py-0.5 text-xs bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 rounded">
                        {c}
                      </span>
                    ))}
                    {(d.generalCondition || []).length > 2 && (
                      <span className="px-1 py-0.5 text-xs text-gray-500 bg-gray-50 dark:bg-gray-800 rounded">
                        +{(d.generalCondition || []).length - 2}
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-2 py-2 text-gray-600 dark:text-gray-300 max-w-24">
                  <div className="truncate">{d.pickupLocality || '—'}</div>
                </td>
                <td className="px-2 py-2 text-gray-600 dark:text-gray-300">
                  <div>{d.reporter?.name || '—'}</div>
                  {d.reporter?.contact && (
                    <div className="text-xs text-gray-500">{d.reporter.contact}</div>
                  )}
                </td>
                <td className="px-2 py-2">
                  {d.vaccination?.known ? (
                    <div className="text-xs">
                      <div className="text-green-600 dark:text-green-400">✓ Known</div>
                      {d.vaccination.rabies && <div className="text-xs text-gray-500">Rabies</div>}
                      {d.vaccination.nineInOne && <div className="text-xs text-gray-500">9-in-1</div>}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-500">Unknown</span>
                  )}
                </td>
                <td className="px-2 py-2">
                  {d.bloodTest?.required ? (
                    <div className="text-xs">
                      <div className="text-blue-600 dark:text-blue-400">✓ Required</div>
                      {d.bloodTest.tests && d.bloodTest.tests.length > 0 && (
                        <div className="text-xs text-gray-500">{d.bloodTest.tests.slice(0,2).join(', ')}</div>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-gray-500">Not required</span>
                  )}
                </td>
                <td className="px-2 py-2">
                  <div className="flex flex-col gap-1">
                    <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${d.status==='released' ? 'text-green-600 bg-green-50 dark:text-green-400 dark:bg-green-900/30' : d.status==='deceased' ? 'text-gray-600 bg-gray-50 dark:text-gray-400 dark:bg-gray-900/30' : 'text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-900/30'}`}>
                      {d.status ? d.status.charAt(0).toUpperCase()+d.status.slice(1) : 'Active'}
                    </span>
                    {d.transferStatus === 'moved-to-ipd' && (
                      <span className="inline-flex px-2 py-1 text-xs font-medium rounded-full text-purple-600 bg-purple-50 dark:text-purple-400 dark:bg-purple-900/30">
                        Moved to IPD
                      </span>
                    )}
                    {d.transferStatus === 'moved-from-abc' && (
                      <span className="inline-flex px-2 py-1 text-xs font-medium rounded-full text-indigo-600 bg-indigo-50 dark:text-indigo-400 dark:bg-indigo-900/30">
                        Moved from ABC
                      </span>
                    )}
                  </div>
                </td>
                <td className="px-2 py-2 text-gray-600 dark:text-gray-300">
                  {d.admissionDate ? dayjs(d.admissionDate).format('DD/MM') : '—'}
                </td>
                <td className="px-2 py-2 text-gray-600 dark:text-gray-300">
                  {d.surgeryTime ? (
                    dayjs(d.surgeryTime).format('DD/MM HH:mm')
                  ) : d.abcCase || (d.generalCondition||[]).includes('ABC') ? (
                    <span className="inline-flex px-2 py-1 text-xs font-medium rounded-full text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-900/30">Surgery Pending</span>
                  ) : (
                    '—'
                  )}
                </td>
                <td className="px-2 py-2 text-gray-600 dark:text-gray-300">
                  {d.releaseDate ? dayjs(d.releaseDate).format('DD/MM') : '—'}
                </td>
                {caseType !== 'abc' && (
                  <td className="px-2 py-2 text-gray-600 dark:text-gray-300">
                    {d.lastDripTime ? dayjs(d.lastDripTime).format('DD/MM HH:mm') : '—'}
                  </td>
                )}
                <td className="px-2 py-2 text-right">
                  <div className="flex justify-end gap-1">
                    <button 
                      onClick={(e) => { e.stopPropagation(); router.push(`/dogs/${String(d._id)}`) }} 
                      className="px-2 py-1 text-xs font-medium text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:text-blue-300 dark:hover:bg-blue-900/30 rounded transition-all duration-200"
                    >
                      View
                    </button>
                    <button 
                      onClick={(e) => { e.stopPropagation(); router.push(`/dogs/${String(d._id)}`) }} 
                      className="px-2 py-1 text-xs font-medium text-gray-600 hover:text-gray-700 hover:bg-gray-50 dark:text-gray-300 dark:hover:text-gray-200 dark:hover:bg-gray-800 rounded transition-all duration-200"
                    >
                      Edit
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}


