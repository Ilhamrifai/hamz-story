import type { Clip, FactClaim, ProjectBundle, Research, ResearchCitation, ResearchFact, ResearchSource } from './types'
import { textHash } from './hikmahCheck'
import { stripVoiceTags } from './speech'

type ScriptClip = Pick<Clip, 'id' | 'title' | 'story' | 'narration'>
export const researchText = (text: string): string => stripVoiceTags(text).normalize('NFKC').replace(/\s+/g, ' ').trim()
const readable = (source: ResearchSource): boolean => source.readStatus === 'page' || source.readStatus === 'abstract'

export function researchFactRevision(idea: string, fact: ResearchFact, sources: ResearchSource[]): string {
  return textHash(JSON.stringify([researchText(idea), researchText(fact.text), fact.sourceIds, fact.evidence?.map((e) => {
    const source = sources.find((s) => s.id === e.sourceId)
    return [e.sourceId, researchText(e.quote), e.scope, source?.url, source?.readStatus, source?.evidenceUrl, source?.accessedAt]
  })]))
}

export function researchScriptRevision(clips: ScriptClip[]): string {
  return textHash(JSON.stringify(clips.map((c) => [c.id, c.title, c.story, researchText(c.narration)])))
}

export function reviewedResearchFact(idea: string, fact: ResearchFact, sources: ResearchSource[]): boolean {
  return !!fact.review && fact.review.verdict !== 'rejected' && fact.review.revision === researchFactRevision(idea, fact, sources)
    && !!fact.evidence?.some((e) => e.scope && e.quote.trim() && fact.sourceIds.includes(e.sourceId) && sources.some((s) => s.id === e.sourceId && readable(s)))
}

/** Keep old projects writable; public citations require the stricter reviewed path below. */
export function usableResearchFacts(research: Research | undefined, idea?: string): ResearchFact[] {
  return research?.useInScript ? research.facts.filter((f) => f.use && f.text.trim()
    && (!f.review || (idea !== undefined && reviewedResearchFact(idea, f, research.sources)))
    && f.sourceIds.some((id) => {
      const source = research.sources.find((s) => s.id === id)
      return source && source.readStatus !== 'unavailable' && (!f.evidence || f.evidence.some((e) => e.sourceId === id && e.quote.trim()))
    })) : []
}

export function researchClipRevision(idea: string, clip: ScriptClip, research: Research): string {
  return textHash(JSON.stringify([researchText(idea), researchText(clip.title), researchText(clip.story), researchText(clip.narration),
    research.facts.map((f) => [f.id, f.use, researchFactRevision(idea, f, research.sources), f.review])]))
}

export function factClaimRevision(claim: FactClaim, clips: ScriptClip[]): string {
  const clip = clips[claim.scene - 1]
  return textHash(JSON.stringify([claim.scene, claim.claim.trim(), claim.source.trim(), clip && [clip.id, clip.title, clip.story, researchText(clip.narration)]]))
}

export function confirmedFactClaims(bundle: Pick<ProjectBundle, 'project' | 'clips'>): FactClaim[] {
  return (bundle.project.editor.factCheck?.claims ?? []).filter((c) => !!bundle.clips[c.scene - 1] && c.done && c.source.trim()
    && c.verifiedRevision === factClaimRevision(c, bundle.clips))
}

/** Both export files use exactly the same evidence, including freshness and source-level checks. */
export function exportResearch(bundle: Pick<ProjectBundle, 'project' | 'clips'>): {
  sources: ResearchSource[]; facts: ResearchFact[]; scenes: { clipIndex: number; citations: ResearchCitation[] }[]
} {
  const { project, clips } = bundle, research = project.editor.research
  if (!research?.useInScript) return { sources: [], facts: [], scenes: [] }
  const eligible = research.facts.filter((f) => f.use && reviewedResearchFact(project.synopsis, f, research.sources))
  const scenes = clips.flatMap((clip, clipIndex) => {
    const review = research.usageReview?.[clip.id]
    if (!review || review.revision !== researchClipRevision(project.synopsis, clip, research)) return []
    const narration = researchText(clip.narration)
    const citations = review.citations.flatMap((citation) => {
      const fact = eligible.find((f) => f.id === citation.factId)
      const passage = researchText(citation.passage)
      if (!fact || !passage || !narration.includes(passage) || !['direct', 'background'].includes(citation.scope)) return []
      const sourceIds = [...new Set(citation.sourceIds)].filter((id) => fact.sourceIds.includes(id)
        && fact.evidence?.some((e) => e.sourceId === id && (e.scope === 'direct' || (e.scope === 'background' && citation.scope === 'background')))
        && research.sources.some((s) => s.id === id && readable(s)))
      return sourceIds.length ? [{ ...citation, sourceIds }] : []
    })
    return citations.length ? [{ clipIndex, citations }] : []
  })
  const citations = scenes.flatMap((s) => s.citations)
  const sourceIds = new Set(citations.flatMap((c) => c.sourceIds))
  const facts = eligible.filter((f) => citations.some((c) => c.factId === f.id)).map((f) => {
    const ids = new Set(citations.filter((c) => c.factId === f.id).flatMap((c) => c.sourceIds))
    return { ...f, sourceIds: f.sourceIds.filter((id) => ids.has(id)), evidence: f.evidence?.filter((e) => ids.has(e.sourceId)) }
  })
  return { sources: research.sources.filter((s) => sourceIds.has(s.id)), facts, scenes }
}
