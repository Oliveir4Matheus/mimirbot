/** The display list Ajustes → HUD gets; labels stay empty when the OS has none. */
export function publicHudDisplays(displays, primaryId) {
  return (Array.isArray(displays) ? displays : []).map((display, index) => ({
    id: display.id,
    label: typeof display.label === "string" ? display.label.trim() : "",
    index: index + 1,
    primary: display.id === primaryId,
    width: display.size?.width ?? display.bounds?.width ?? 0,
    height: display.size?.height ?? display.bounds?.height ?? 0,
    scaleFactor: display.scaleFactor || 1,
  }));
}
