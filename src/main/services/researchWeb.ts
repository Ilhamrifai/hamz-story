import { lookup } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { load } from 'cheerio'
import type { ResearchSource } from '@shared/types'

const UA = 'BangStory/1.0 (educational source research)'
const MAX_BYTES = 3_000_000
const blocked = new BlockList()
for (const [ip, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]
] as const) blocked.addSubnet(ip, prefix, 'ipv4')

export function isPublicAddress(address: string): boolean {
  if (isIP(address) === 4) return !blocked.check(address, 'ipv4')
  // Only global-unicast IPv6; reject mapped IPv4, link-local and transition addresses.
  return isIP(address) === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !/^2002:/i.test(address) && !/^2001:(?:0{1,4}|db8):/i.test(address)
}

export function publicUrl(value: string): URL {
  const url = new URL(value)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    (url.port && !['80', '443'].includes(url.port)) || host === 'localhost' || host.endsWith('.localhost') ||
    (isIP(host) && !isPublicAddress(host))) throw new Error('Gunakan tautan artikel publik dengan http atau https.')
  url.hash = ''
  return url
}

export interface WebResponse { url: string; type: string; body: string }

/** Pin the validated DNS address and recheck redirects, so pasted articles cannot reach local services. */
export async function fetchResearchPage(value: string, hops = 0): Promise<WebResponse> {
  const url = publicUrl(value)
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const signal = AbortSignal.timeout(12_000)
  const addresses = await new Promise<{ address: string; family: number }>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('Sumber terlalu lama merespons.')), { once: true })
    lookup(host, { all: true }).then((all) => {
      if (!all.length || all.some((a) => !isPublicAddress(a.address))) throw new Error('Tautan mengarah ke alamat jaringan yang tidak diizinkan.')
      resolve(all[0])
    }).catch(reject)
  })
  const result = await new Promise<{ status: number; location?: string; type: string; body: string }>((resolve, reject) => {
    const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      signal, family: addresses.family,
      lookup: (_hostname, _options, callback) => callback(null, addresses.address, addresses.family),
      headers: { 'User-Agent': UA, Accept: 'application/json, text/html, application/xml, text/plain;q=0.8', 'Accept-Encoding': 'identity' }
    }, (response) => {
      const status = response.statusCode ?? 0
      const type = String(response.headers['content-type'] ?? '')
      if (status >= 300 && status < 400) {
        response.resume()
        resolve({ status, location: response.headers.location, type, body: '' })
        return
      }
      if (status < 200 || status >= 300) {
        response.resume()
        reject(new Error(`Sumber menjawab HTTP ${status}.`))
        return
      }
      if (!/json|html|xml|text\/plain/i.test(type)) {
        response.destroy()
        reject(new Error(/pdf/i.test(type) ? 'PDF langsung belum dibaca. Gunakan halaman artikel atau tautan DOI agar abstraknya bisa dicari.' : 'Format sumber belum bisa dibaca. Gunakan halaman artikel atau DOI.'))
        return
      }
      const chunks: Buffer[] = []
      let size = 0
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > MAX_BYTES) { response.destroy(new Error('Halaman sumber terlalu besar.')); return }
        chunks.push(chunk)
      })
      response.on('end', () => resolve({ status, type, body: Buffer.concat(chunks).toString('utf8') }))
      response.on('error', reject)
    })
    request.on('error', reject)
    request.end()
  })
  if (result.status >= 300 && result.status < 400) {
    if (!result.location || hops >= 4) throw new Error('Tautan sumber terlalu banyak mengalihkan halaman.')
    return fetchResearchPage(new URL(result.location, url).href, hops + 1)
  }
  return { url: url.href, type: result.type, body: result.body }
}

export const cleanText = (text: string): string => text.replace(/\s+/g, ' ').trim()
export const htmlText = (html: string): string => cleanText(load(html).text())
export const siteOf = (url: string): string => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

export function doiOf(value: string): string | undefined {
  let decoded: string
  try { decoded = decodeURIComponent(value) } catch { return undefined }
  const match = decoded.match(/10\.\d{4,9}\/[^\s<>"?#]+/i)
  return match?.[0].replace(/[.,;]+$/, '')
}

export interface ResearchDocument {
  source: Omit<ResearchSource, 'id'>
  text: string
}

export function sourceKind(url: string): NonNullable<ResearchSource['kind']> {
  const host = siteOf(url)
  if (/(^|\.)wikipedia\.org$/.test(host)) return 'encyclopedia'
  if (/(\.gov|\.edu|\.ac\.[a-z]{2}|\.edu\.[a-z]{2})$/.test(host) || /(^|\.)(whoi\.edu|who\.int|ipcc\.ch|unesco\.org)$/.test(host)) return 'institution'
  return 'web'
}

function yearOf(value: unknown): number | undefined {
  const year = Number(String(value ?? '').match(/\b(?:19|20)\d{2}\b/)?.[0])
  return year >= 1800 && year <= new Date().getFullYear() + 1 ? year : undefined
}

interface CrossrefWork {
  DOI?: string; title?: string[]; abstract?: string; URL?: string; type?: string
  published?: { 'date-parts'?: number[][] }
}

function crossrefDocument(work: CrossrefWork): ResearchDocument | null {
  if (!work.DOI || !work.title?.[0]) return null
  const text = htmlText(work.abstract ?? '')
  return { source: { url: `https://doi.org/${work.DOI}`, title: htmlText(work.title[0]), site: 'doi.org',
    doi: work.DOI, kind: 'journal', year: work.published?.['date-parts']?.[0]?.[0],
    readStatus: text.length >= 160 ? 'abstract' : undefined,
    evidenceUrl: `https://api.crossref.org/works/${encodeURIComponent(work.DOI)}` }, text: text.length >= 160 ? text : '' }
}

async function jsonAt(url: string): Promise<any> {
  const response = await fetchResearchPage(url)
  return JSON.parse(response.body)
}

/** Independent indexes: a provider requiring a key or limiting requests does not disable the others. */
export async function searchPublications(queries: string[], biomedical: boolean): Promise<{ documents: ResearchDocument[]; notes: string[] }> {
  const jobs = queries.slice(0, 2).flatMap((query) => {
    const q = encodeURIComponent(query)
    const providers: { name: string; run: () => Promise<ResearchDocument[]> }[] = [
      { name: 'Crossref', run: async () => {
        const data = await jsonAt(`https://api.crossref.org/works?query.bibliographic=${q}&filter=type:journal-article&rows=4&select=DOI,title,abstract,published,URL,type`)
        return (data.message?.items ?? []).map(crossrefDocument).filter(Boolean)
      } },
      { name: 'OpenAlex', run: async () => {
        const data = await jsonAt(`https://api.openalex.org/works?search=${q}&per-page=4`)
        return (data.results ?? []).flatMap((work: any): ResearchDocument[] => {
          const inverse = work.abstract_inverted_index ?? {}
          const words: string[] = []
          for (const [word, positions] of Object.entries(inverse)) for (const n of positions as number[]) if (Number.isInteger(n) && n >= 0 && n < 15_000) words[n] = word
          const text = cleanText(words.join(' '))
          if (!work.doi || !work.display_name) return []
          return [{ source: { url: work.doi, title: work.display_name, site: 'doi.org', doi: doiOf(work.doi), kind: 'journal', year: yearOf(work.publication_year),
            readStatus: text.length >= 160 ? 'abstract' : undefined, evidenceUrl: work.id }, text: text.length >= 160 ? text : '' }]
        })
      } }
    ]
    if (biomedical) providers.push({ name: 'Europe PMC', run: async () => {
      const data = await jsonAt(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${q}&format=json&resultType=core&pageSize=4`)
      return (data.resultList?.result ?? []).flatMap((work: any): ResearchDocument[] => {
        if (!work.title || !work.id || !work.source) return []
        const url = work.doi ? `https://doi.org/${work.doi}` : `https://europepmc.org/article/${work.source}/${work.id}`
        const text = htmlText(work.abstractText ?? '')
        return [{ source: { url, title: htmlText(work.title), site: siteOf(url), doi: work.doi, year: yearOf(work.pubYear), kind: 'journal',
          readStatus: text.length >= 160 ? 'abstract' : undefined,
          evidenceUrl: `https://europepmc.org/article/${work.source}/${work.id}` }, text: text.length >= 160 ? text : '' }]
      })
    } })
    return providers.map(async ({ name, run }) => {
      try { return { name, documents: await run(), reason: '' } }
      catch (error) { return { name, documents: null, reason: /HTTP \d{3}/.exec((error as Error).message)?.[0] ?? 'koneksi atau respons tidak tersedia' } }
    })
  })
  const results = await Promise.all(jobs)
  const notes = [...new Set(results.filter((r) => !r.documents).map((r) => `${r.name} belum bisa dipakai (${r.reason}); sumber lain tetap dicari.`))]
  const byKey = new Map<string, ResearchDocument>()
  for (const doc of results.flatMap((r) => r.documents ?? [])) {
    const key = (doc.source.doi ?? doc.source.url).toLowerCase()
    if (!byKey.has(key) || (!byKey.get(key)!.text && doc.text)) byKey.set(key, doc)
  }
  return { documents: [...byKey.values()], notes }
}

/** Passive HTML only: no scripts, cookies, logins, paywall workarounds or browser profiles. */
export async function readResearchDocument(candidate: ResearchDocument): Promise<ResearchDocument> {
  const source = { ...candidate.source, accessedAt: Date.now() }
  delete source.readNote
  if (candidate.text.length >= 160) return { source, text: candidate.text.slice(0, 12_000) }
  try {
    const doi = source.doi ?? doiOf(source.url)
    if (doi) {
      source.doi = doi
      source.kind = 'journal'
      try {
        const work = (await jsonAt(`https://api.crossref.org/works/${encodeURIComponent(doi)}`)).message
        const found = crossrefDocument(work)
        if (found && found.source.doi?.toLowerCase() === doi.toLowerCase()) {
          Object.assign(source, { title: found.source.title, year: found.source.year, url: found.source.url, site: found.source.site })
          if (found.text) return { source: { ...source, readStatus: 'abstract', evidenceUrl: found.source.evidenceUrl }, text: found.text.slice(0, 12_000) }
        }
      } catch { /* A publisher page may still have readable text when metadata is unavailable. */ }
    }
    const response = await fetchResearchPage(source.url)
    source.url = response.url
    source.site = siteOf(response.url)
    const $ = load(response.body)
    const meta = (name: string): string => $(`meta[name="${name}"], meta[property="${name}"]`).first().attr('content')?.trim() ?? ''
    const title = meta('citation_title') || meta('og:title') || $('title').first().text().trim()
    if (/access denied|page not found|just a moment|verify.*human|captcha|sign in to|error 40[34]/i.test(title)) throw new Error('Halaman dibatasi, tidak ditemukan, atau meminta verifikasi browser.')
    if (title) source.title = cleanText(title).slice(0, 300)
    source.doi ??= doiOf(meta('citation_doi') || meta('dc.identifier') || '')
    source.year ??= yearOf(meta('citation_publication_date') || meta('article:published_time') || meta('dc.date'))
    source.kind = source.doi ? 'journal' : sourceKind(response.url)
    $('script, style, nav, header, footer, aside, form, noscript, svg, [role="navigation"], .references, #references, .cookie-banner').remove()
    const abstract = $('[id="abstract"], .abstract, [class*="abstract-content"], [data-title="Abstract"]').first()
    let text = cleanText(abstract.text())
    let status: ResearchSource['readStatus'] = 'abstract'
    if (text.length < 160) {
      const main = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : $('[role="main"]').first().length ? $('[role="main"]').first() : $('body')
      text = cleanText(main.find('h1, h2, h3, p, li').map((_i, el) => $(el).text()).get().join('\n'))
      status = 'page'
    }
    if (text.length < 200 || /enable javascript.*cookies|checking your browser|purchase.*access to this article/i.test(text.slice(0, 1000)))
      throw new Error('Isi artikel belum terbaca. Halaman mungkin hanya metadata, terkunci, atau membutuhkan JavaScript.')
    return { source: { ...source, readStatus: status, evidenceUrl: response.url }, text: text.slice(0, 12_000) }
  } catch (error) {
    const message = (error as Error).message
    return { source: { ...source, readStatus: 'unavailable', readNote: message.includes('Sumber') || message.includes('Halaman') || message.includes('artikel') || message.includes('PDF') || message.includes('Tautan') || message.includes('Format') ? message : 'Sumber belum bisa diakses. Coba lagi atau gunakan halaman artikel/DOI lain.' }, text: '' }
  }
}
