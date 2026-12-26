import { readFileSync, appendFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const roadmap = readFileSync(new URL('../docs/roadmap.md', import.meta.url), 'utf8')
const phase = process.env.PHASE
if (!/^[2-6]$/.test(phase ?? '')) throw new Error('Choose a phase from 2 through 6.')
const section = roadmap.split(/^## /m).find((s) => s.startsWith('Phase ' + phase + ' — '))
if (!section || !section.includes('**Acceptance**') || !/^- \[[ x]\] /m.test(section))
  throw new Error('Incomplete phase definition')
const [title, ...lines] = section.trim().split('\n')
const marker = '<!-- aisle-95-phase-' + phase + ' -->'
const body = lines.join('\n').trim() + '\n\n' + marker
function report(message) {
  console.log(message)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n')
}
report('# ' + title + '\n\n' + body)
if (process.env.PREVIEW === 'false') {
  const repo = process.env.GITHUB_REPOSITORY
  if (!repo || process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Run on the main branch.')
  const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim()
  const existing = gh(
    'api',
    '--paginate',
    'repos/' + repo + '/issues?state=all&per_page=100',
    '--jq',
    '.[] | select(.pull_request == null and (.body // "" | contains("' + marker + '"))) | .html_url',
  ).split('\n')[0]
  const url = existing || gh('issue', 'create', '--repo', repo, '--title', title, '--body', body)
  report('\n[Open phase tracker](' + url + ')')
}
