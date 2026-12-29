const DEFAULT_IDEAS = [
  'stretch your back and shoulders',
  'look at something far away for a minute',
  'drink a glass of water',
  'take a short walk',
  'open a window and breathe',
  'rest your wrists and hands',
  'close your eyes and relax',
  'tidy your desk',
];

/**
 * Returns a function that picks a random idea for a break, never the same one twice in a row.
 */
const createIdeaPicker = (ideas = DEFAULT_IDEAS, random = Math.random) => {
  let last;

  return () => {
    const others = ideas.filter((idea) => idea !== last);
    const choices = others.length > 0 ? others : ideas;

    last = choices[Math.floor(random() * choices.length)];
    return last;
  };
};

module.exports = createIdeaPicker;
