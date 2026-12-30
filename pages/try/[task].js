import { trials } from '../../lib/previewTabs.mjs'

export { default } from '../try'

export function getStaticPaths() {
  return {paths:trials.map(tab=>tab.path),fallback:false}
}

export function getStaticProps({params}) {
  return {props:{task:params.task}}
}
