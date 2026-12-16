/** Numbered steps: an ink numeral, the step's h3 and a line. A row from 900px for three or four steps; a list otherwise. */
export function KitSteps({ steps }: { steps: { title: string; body: string }[] }) {
  const row = steps.length >= 3 && steps.length <= 4;
  return (
    // The explicit role is load-bearing: list-style:none drops the list role in WebKit, and the numerals are aria-hidden.
    <ol role="list" className={row ? "kit-steps kit-row" : "kit-steps"}>
      {steps.map((s, i) => (
        <li key={s.title}>
          <b aria-hidden="true">{i + 1}</b>
          <div>
            <h3 className="kit-st-n">{s.title}</h3>
            <p className="kit-st-b">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
