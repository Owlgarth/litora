// The measures of the football pitch of the "Football" style, the same on both boards. The map lies around (0, 0).
export const PITCH = {
  inset: 0.25, // from the edge of the map to the outer line
  stripe: 1.45, // the width of one mown stripe
  deep: 1, // the areas before the two goals
  wide: 2.2, // half of their width
  arc: 1.9,
  bow: Math.acos(1 / 1.9), // where the arc meets its area
}
