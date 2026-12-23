import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { createChange, getFiles, listTools } from "../api/catalog";
import type { ChangeIn, Tool } from "../api/catalog";
import { canonicalKey } from "../approval";
import { Lines } from "../Diff";
import {
  changedFiles,
  firstCase,
  manifestPath,
  NAME,
  newAgent,
  nextVersion,
  NO_SKILL_TEST,
  promptPath,
  readManifest,
  setField,
  skillPath,
  skillTemplate,
  skillTest,
  strings,
  toFiles,
} from "../editor";
import type { Files, SkillTestDraft } from "../editor";
import { useSession } from "../session";
import { ErrorBox, Loading } from "../ui";
import { SkillTest } from "./SkillTest";

const KINDS: Record<string, string> = { read: "okuma", write: "yazma", egress: "dışarı erişim" };

interface EditorProps {
  agent: string;
  original: Files;
  initial: Files;
  tools: Tool[];
}

function Editor({ agent, original, initial, tools }: EditorProps) {
  const isNew = Object.keys(original).length === 0;
  const [files, setFiles] = useState(initial);
  const [example, setExample] = useState({ question: "", expected: "" });
  const [skill, setSkill] = useState("");
  const [tests, setTests] = useState<Record<string, SkillTestDraft>>({});
  const [title, setTitle] = useState(isNew ? `${agent}: yeni agent` : `${agent}: değişiklik`);
  const [preview, setPreview] = useState(false);
  const save = useMutation({
    // The same content sent twice is one pull request.
    mutationFn: (body: ChangeIn) => createChange(body, canonicalKey(body)),
    onSuccess: (change) => location.assign(`#/degisiklik/${change.id}`),
  });

  const yaml = files[manifestPath(agent)] ?? "";
  const manifest = readManifest(yaml);
  const edit = (changes: Files) => {
    setPreview(false);
    setFiles((old) => ({ ...old, ...changes }));
  };
  const set = (path: string, content: string) => edit({ [path]: content });
  const setYaml = (key: string, value: unknown) =>
    set(manifestPath(agent), setField(yaml, key, value));
  const allowed = strings(manifest?.tools);
  const skills = strings(manifest?.skills);
  const published = readManifest(original[manifestPath(agent)] ?? "")?.version;
  // A skill written here (not one in the catalog, not a shared one) comes with its test.
  const added = skills.filter(
    (name) =>
      files[skillPath(agent, name)] !== undefined && original[skillPath(agent, name)] === undefined,
  );
  const written = added.map((name) => skillTest(name, tests[name] ?? NO_SKILL_TEST));
  const proposed: Files = Object.assign(
    {},
    // A new skill taken off the list again is not proposed.
    Object.fromEntries(
      Object.entries(files).filter(
        ([path]) =>
          original[path] !== undefined ||
          !path.startsWith(`agents/${agent}/skills/`) ||
          added.some((name) => path === skillPath(agent, name)),
      ),
    ),
    isNew ? firstCase(agent, example.question, example.expected) : {},
    ...written,
  );
  const changes = changedFiles(original, proposed);
  const missing =
    isNew && !(example.question.trim() && example.expected.trim())
      ? "Yeni agent için örnek soru ve cevapta geçmesi gereken ifade gerekir."
      : written.includes(null)
        ? "Yeni becerinin testi eksik: araç ya da ifade, bir de iki örnek soru gerekir."
        : null;

  const text = (label: string, key: string) => (
    <label>
      {label}
      <input value={String(manifest?.[key] ?? "")} onChange={(e) => setYaml(key, e.target.value)} />
    </label>
  );

  return (
    <form className="editor" onSubmit={(e) => e.preventDefault()}>
      {manifest === null && (
        <p className="warning" role="alert">
          agent.yaml okunamıyor. Aşağıdaki metni düzeltin.
        </p>
      )}
      {manifest && (
        <>
          {text("Amaç", "purpose")}
          {isNew && text("Sahip ekip", "owner")}
          {text(isNew ? "Sürüm" : `Sürüm (yayındaki: ${String(published)})`, "version")}
          <label>
            Veri yetkileri (virgülle)
            <input
              value={strings(manifest.data_scopes).join(", ")}
              onChange={(e) =>
                setYaml(
                  "data_scopes",
                  e.target.value.split(",").map((s) => s.trimStart()),
                )
              }
            />
          </label>
        </>
      )}
      <label>
        Talimat (prompt.md)
        <textarea
          rows={10}
          value={files[promptPath(agent)] ?? ""}
          onChange={(e) => set(promptPath(agent), e.target.value)}
        />
      </label>
      {manifest && (
        <>
          <fieldset className="list">
            <legend>İzinli araçlar</legend>
            {tools.map((tool) => (
              <label key={tool.name} className="choice">
                <input
                  type="checkbox"
                  checked={allowed.includes(tool.name)}
                  onChange={(e) =>
                    setYaml(
                      "tools",
                      e.target.checked
                        ? [...allowed, tool.name]
                        : allowed.filter((name) => name !== tool.name),
                    )
                  }
                />
                <span>
                  <strong>{tool.name}</strong> ({KINDS[tool.kind] ?? tool.kind}, veri:{" "}
                  {tool.data_class}): {tool.description}
                </span>
              </label>
            ))}
          </fieldset>
          {skills.map((name) => (
            <div key={name}>
              <label>
                Beceri: {name}
                <textarea
                  rows={6}
                  value={files[skillPath(agent, name)] ?? ""}
                  onChange={(e) => set(skillPath(agent, name), e.target.value)}
                />
              </label>
              {added.includes(name) && (
                <SkillTest
                  skill={name}
                  tools={allowed}
                  test={tests[name] ?? NO_SKILL_TEST}
                  onChange={(test) => {
                    setPreview(false);
                    setTests((old) => ({ ...old, [name]: test }));
                  }}
                />
              )}
              <button
                type="button"
                onClick={() =>
                  setYaml(
                    "skills",
                    skills.filter((s) => s !== name),
                  )
                }
              >
                {name} becerisini listeden çıkar
              </button>
            </div>
          ))}
          <div className="filters">
            <label>
              Yeni beceri adı
              <input value={skill} onChange={(e) => setSkill(e.target.value)} />
            </label>
            <button
              type="button"
              disabled={!NAME.test(skill) || skills.includes(skill)}
              onClick={() => {
                const path = skillPath(agent, skill);
                edit({
                  [path]: files[path] ?? skillTemplate(skill),
                  [manifestPath(agent)]: setField(yaml, "skills", [...skills, skill]),
                });
                setSkill("");
              }}
            >
              Beceri ekle
            </button>
          </div>
        </>
      )}
      {isNew && (
        <fieldset className="list">
          <legend>İlk test durumu</legend>
          {(["question", "expected"] as const).map((field) => (
            <label key={field}>
              {field === "question" ? "Örnek soru" : "Cevapta mutlaka geçmesi gereken ifade"}
              <textarea
                rows={2}
                value={example[field]}
                onChange={(e) => {
                  setPreview(false);
                  setExample((old) => ({ ...old, [field]: e.target.value }));
                }}
              />
            </label>
          ))}
        </fieldset>
      )}
      <details open={manifest === null || undefined}>
        <summary>agent.yaml (bütün ayarlar)</summary>
        <label>
          agent.yaml
          <textarea
            className="code"
            rows={18}
            value={yaml}
            onChange={(e) => set(manifestPath(agent), e.target.value)}
          />
        </label>
      </details>
      {missing && <p className="note">{missing}</p>}
      <div className="actions start">
        <button
          type="button"
          disabled={changes.length === 0 || manifest === null || missing !== null}
          onClick={() => setPreview(true)}
        >
          Farkı göster
        </button>
      </div>
      {preview && (
        <section aria-labelledby="diff-title">
          <h2 id="diff-title">Kaydedilecek fark</h2>
          {changes.map((file) => (
            <figure key={file.path}>
              <figcaption>
                {file.path}
                {original[file.path] === undefined && " (yeni dosya)"}
              </figcaption>
              <Lines before={original[file.path] ?? ""} after={file.content} />
            </figure>
          ))}
          <label>
            Değişikliğin başlığı
            <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <p className="note">
            Kaydet, agent-catalog'da bir pull request açar. Buradan hiçbir şey yayınlanmaz: yayın,
            CI denetimleri ve inceleme sonrasında olur.
          </p>
          <ErrorBox error={save.error} />
          <div className="actions start">
            <button
              type="button"
              className="primary"
              disabled={!title.trim() || save.isPending || save.isSuccess}
              onClick={() => save.mutate({ agent, title: title.trim(), files: changes })}
            >
              Kaydet
            </button>
          </div>
        </section>
      )}
    </form>
  );
}

function ExistingEditor({ agent, tools }: { agent: string; tools: Tool[] }) {
  const files = useQuery({
    queryKey: ["files", agent],
    queryFn: () => getFiles(agent),
    staleTime: Infinity, // a refetch must not replace what is being typed
    gcTime: 0,
  });
  if (files.error) return <ErrorBox error={files.error} />;
  if (!files.data) return <Loading />;
  const original = toFiles(files.data.files);
  const path = manifestPath(agent);
  const manifest = readManifest(original[path] ?? "");
  if (manifest?.type !== "md") {
    return (
      <p className="warning">
        Bu agent md türünde değil (type: {String(manifest?.type)}). Buradan yalnız md agent
        düzenlenir.
      </p>
    );
  }
  // A changed package needs a new version, so the next patch number is filled in.
  const version = nextVersion(String(manifest.version));
  const initial = { ...original, [path]: setField(original[path]!, "version", version) };
  return <Editor agent={agent} original={original} initial={initial} tools={tools} />;
}

function NewEditor({ tools }: { tools: Tool[] }) {
  const { user } = useSession();
  const [name, setName] = useState("");
  const [agent, setAgent] = useState<string | null>(null);
  if (agent) {
    return (
      <>
        <h2>{agent}</h2>
        <Editor agent={agent} original={{}} initial={newAgent(agent, user.tenant)} tools={tools} />
      </>
    );
  }
  return (
    <form
      className="filters"
      onSubmit={(e) => {
        e.preventDefault();
        if (NAME.test(name)) setAgent(name);
      }}
    >
      <label>
        Agent adı (küçük harf, rakam, tire)
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <button type="submit" disabled={!NAME.test(name)}>
        Devam
      </button>
    </form>
  );
}

export function EditorPage({ agent }: { agent: string | null }) {
  const tools = useQuery({ queryKey: ["tools"], queryFn: listTools });
  return (
    <>
      <h1>{agent ? `${agent} düzenle` : "Yeni agent"}</h1>
      <ErrorBox error={tools.error} />
      {tools.isPending && <Loading />}
      {tools.data &&
        (agent ? (
          <ExistingEditor agent={agent} tools={tools.data} />
        ) : (
          <NewEditor tools={tools.data} />
        ))}
    </>
  );
}
