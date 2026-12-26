// The three town plans' pictures (Of Fire and Fang, brief docs/art/of-fire-and-fang-plans.md 4) for the Stronghold page:
// the same files as the game's (arcade-frontend/public/sprites/of-fire-and-fang-plans, tools/fang-plan-pictures).
import plans from './fangPlans/plans.json'

const files = import.meta.glob<string>('./fangPlans/*.webp', { eager: true, query: '?url', import: 'default' })
const NAMES = { 'stone-ring': 'Stone Ring', firelight: 'Firelight', watchposts: 'Watchposts' }
export const PLAN_PICTURES = (Object.keys(NAMES) as (keyof typeof NAMES)[]).map((k) => ({ name: NAMES[k], url: files[`./fangPlans/${plans.pictures[k]}`] }))
