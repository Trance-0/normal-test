import { explorationStudies } from './studies-exploration.mjs'
import { socialStudies } from './studies-social.mjs'
import { reasoningStudies } from './studies-reasoning.mjs'
import { promiseStudies } from './studies-promises.mjs'

// Keep the route and schedule articles available for archived and trial tasks.
export const papers = { ...explorationStudies, ...socialStudies, ...reasoningStudies, ...promiseStudies }

// The initial article stays put during a run, even when answers are edited.
export function drawStudies(random = Math.random) {
  return Object.fromEntries(Object.entries(papers).map(([id, list]) => [id, Math.floor(random()*list.length)]))
}
