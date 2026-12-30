import { versions } from '../../lib/previewTabs.mjs'

export { default } from '../writing'

export function getStaticPaths() {
  return {paths:versions.map(tab=>tab.path),fallback:false}
}

export function getStaticProps({params}) {
  return {props:{draft:params.draft}}
}
