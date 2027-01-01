import { notFound } from 'next/navigation'

/** Every screen address is served by the app in the layout. Unknown API and file addresses still answer 404. */
export default async function Page({ params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug = [] } = await params
  if (slug[0] === 'api' || slug.at(-1)?.includes('.')) notFound()
  return null
}
