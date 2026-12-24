import { seasonalTheme } from './calendar.mjs';

// Only the visual wrapper is touched; no game state or input is changed.
export function decorateSeason(element, context) {
  const theme = seasonalTheme(context);
  if (theme) element.dataset.seasonalTheme = theme.id;
  else delete element.dataset.seasonalTheme;
}
