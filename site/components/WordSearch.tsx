import type { WordSearch as WordSearchData } from "@/lib/activity";

export function WordSearch({ search }: { search: WordSearchData }) {
  const description = `Word search grid, ${search.size} by ${search.size} letters. Find: ${search.words.join(", ")}.`;
  return (
    <div className="wordsearch-wrap">
      <div
        className="wordsearch"
        role="img"
        aria-label={description}
        style={{ gridTemplateColumns: `repeat(${search.size}, minmax(0, 1fr))` }}
      >
        {search.grid.flatMap((row, rowIndex) =>
          row.map((letter, colIndex) => (
            <span className="wordsearch__cell" key={`${rowIndex}-${colIndex}`}>
              {letter}
            </span>
          )),
        )}
      </div>
      <ul className="wordsearch__words" aria-label="Words to find">
        {search.words.map((word) => (
          <li key={word}>{word}</li>
        ))}
      </ul>
      {search.placements.length > 0 ? (
        <details className="wordsearch__key">
          <summary>Parent answer key</summary>
          <ol>
            {search.placements.map((placement) => (
              <li key={placement.word}>
                {placement.word}: row {placement.row}, column {placement.col}, {placement.direction}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
