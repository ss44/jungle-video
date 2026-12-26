import { expect, test } from '@playwright/test'
import { suggestedEpisode, type Episode } from '../src/plex'

function item(number: number, season = 1, watched = false, offset = 0, lastViewed = 0): Episode {
  return {
    key: String(number),
    number,
    season,
    watched,
    offset,
    lastViewed,
    title: 'Test',
    duration: 3600000,
    url: '',
    summary: '',
  }
}
test('continue the latest in-progress regular episode and skip specials for the next unwatched', () => {
  const specials = item(1, 0)
  const previous = item(1, 1, true)
  const next = item(2, 1)
  const started = item(1, 2, false, 1234, 20)
  const rewound = item(3, 1, true, 3000, 10)
  expect(suggestedEpisode([specials, previous, next, rewound, started])).toBe(started)
  expect(suggestedEpisode([specials, previous, next])).toBe(next)
  expect(suggestedEpisode([specials])).toBe(specials)
  expect(suggestedEpisode([previous])).toBe(previous)
  expect(suggestedEpisode([])).toBeUndefined()
})
