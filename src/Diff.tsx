import { diffLines } from "diff";
import { visible } from "./approval";

/** Line difference of two texts, marked with + and - as well as colour. */
export function Lines({ before, after }: { before: string; after: string }) {
  return (
    <pre className="diff" tabIndex={0}>
      {diffLines(before, after).flatMap((part, i) => {
        const [sign, name] = part.added ? ["+ ", "add"] : part.removed ? ["- ", "del"] : ["  "];
        return part.value
          .replace(/\n$/, "")
          .split("\n")
          .map((line, j) => (
            <span key={`${i}-${j}`} className={name}>
              {`${sign}${visible(line)}\n`}
            </span>
          ));
      })}
    </pre>
  );
}
