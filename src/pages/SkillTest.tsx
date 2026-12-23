import type { SkillTestDraft } from "../editor";

const FIELDS = [
  ["phrases", "Beceri çalışınca cevapta geçen ifadeler (her satıra bir tane)"],
  ["fires", "Beceriyi çalıştırması gereken örnek soru"],
  ["silent", "Beceriyi çalıştırmaması gereken örnek soru"],
] as const;

/** A new skill comes with its test: what shows that it acted, and when it should. */
export function SkillTest({
  skill,
  tools,
  test,
  onChange,
}: {
  skill: string;
  tools: string[];
  test: SkillTestDraft;
  onChange: (test: SkillTestDraft) => void;
}) {
  return (
    <fieldset className="list">
      <legend>{skill} becerisinin testi</legend>
      <p className="note">Becerinin çalıştığını bir araç çağrısı ya da bir ifade göstermeli.</p>
      {tools.map((tool) => (
        <label key={tool} className="choice">
          <input
            type="checkbox"
            checked={test.tools.includes(tool)}
            onChange={(e) =>
              onChange({
                ...test,
                tools: e.target.checked
                  ? [...test.tools, tool]
                  : test.tools.filter((t) => t !== tool),
              })
            }
          />
          <span>{tool} çağrılır</span>
        </label>
      ))}
      {FIELDS.map(([field, label]) => (
        <label key={field}>
          {label}
          <textarea
            rows={2}
            value={test[field]}
            onChange={(e) => onChange({ ...test, [field]: e.target.value })}
          />
        </label>
      ))}
    </fieldset>
  );
}
