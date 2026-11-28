"use client";

import { useState } from "react";
import { studentCategories, validStudentSelections } from "@/lib/student-profiles.mjs";
import type { Selections, Student } from "@/lib/visit-types";
import { Icon } from "../../visual";

type ApiError = { error?: string };

async function responseData<T>(response: Response) {
  const data = await response.json().catch(() => null) as (T & ApiError) | null;
  if (!response.ok || !data) {
    throw new Error(data?.error || "通信できませんでした。もう一度お試しください。");
  }
  return data;
}

export function StudentAdmin() {
  const [password, setPassword] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [code, setCode] = useState("");
  const [selections, setSelections] = useState<Selections>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const selected = students.find((student) => student.code === code);

  async function unlock(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !password) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/admin/students", {
        cache: "no-store",
        headers: { "X-Student-Admin-Password": password }
      });
      const data = await responseData<{ students: Student[] }>(response);
      setStudents(data.students);
      const first = data.students[0];
      setCode(first?.code ?? "");
      setSelections(first?.selections ?? {});
      setNotice("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "学生データを開けませんでした。");
    } finally { setBusy(false); }
  }

  function chooseStudent(nextCode: string) {
    const next = students.find((student) => student.code === nextCode);
    setCode(nextCode);
    setSelections(next?.selections ?? {});
    setNotice("");
    setError("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !validStudentSelections(selections) || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/admin/students/${selected.code}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "X-Student-Admin-Password": password
        },
        body: JSON.stringify({ selections })
      });
      const data = await responseData<{ student: Student }>(response);
      setStudents((current) => current.map((student) =>
        student.code === data.student.code ? data.student : student
      ));
      setNotice(`${data.student.name}さんのプロフィールを保存しました。`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "プロフィールを保存できませんでした。");
    } finally { setBusy(false); }
  }

  function lock() {
    setPassword("");
    setStudents([]);
    setCode("");
    setSelections({});
    setError("");
    setNotice("");
  }

  return <main className="site-main site-main-subpage student-admin">
    <div className="subpage-heading">
      <p className="eyebrow">スタッフ設定</p>
      <h1>学生プロフィール</h1>
      <p>各学生について、4つのカテゴリから1つずつ選んでください。選択は学生IDと物語に反映されます。</p>
    </div>
    {!students.length ? <form className="builder-form student-admin-login" onSubmit={(event) => void unlock(event)}>
      <div className="name-field">
        <label htmlFor="student-admin-password">スタッフ用パスワード</label>
        <input id="student-admin-password" type="password" autoComplete="current-password"
          value={password} onChange={(event) => setPassword(event.currentTarget.value)} required/>
      </div>
      {error && <p className="feedback" role="alert">{error}</p>}
      <button className="button button-primary" type="submit" disabled={busy || !password}>
        {busy ? "確認しています" : "学生データを開く"}
      </button>
    </form> : <>
      <div className="student-admin-toolbar">
        <label className="booth-picker">
          学生ブース
          <select value={selected?.code ?? ""} onChange={(event) => chooseStudent(event.currentTarget.value)}>
            {students.map((student) => <option key={student.code} value={student.code}>
              {student.booth}　{student.name}
            </option>)}
          </select>
        </label>
        <button className="text-button" type="button" onClick={lock}>ロック</button>
      </div>
      {selected && <form className="builder-form student-admin-form" onSubmit={(event) => void save(event)}>
        {selected.selectionsTemporary && <p className="feedback" role="status">
          仮データです。実際の回答を集めたら選び直して保存してください。
        </p>}
        {studentCategories.map(({ id, label, part, icon, choices }) => (
          <fieldset key={id} className="choice-group">
            <legend className="sr-only">{label}</legend>
            <div className="choice-heading">
              <span className={`choice-icon choice-icon-${id}`}><Icon name={icon} size={20}/></span>
              <div><h2>{label}</h2><p>{part}</p></div>
            </div>
            <div className="choice-options">
              {choices.map(([key, choice, shape]) => <label className="choice" key={key}>
                <input type="radio" name={`student-${id}`} value={key}
                  checked={selections[id] === key}
                  onChange={() => { setSelections((current) => ({ ...current, [id]: key })); setNotice(""); }}/>
                <span className="choice-inner"><i aria-hidden="true" className={`shape shape-${shape}`}/>{choice}</span>
              </label>)}
            </div>
          </fieldset>
        ))}
        {error && <p className="feedback" role="alert">{error}</p>}
        {notice && <p className="feedback" role="status">{notice}</p>}
        <button className="button button-primary" type="submit" disabled={busy || !validStudentSelections(selections)}>
          {busy ? "保存しています" : "プロフィールを保存"}
        </button>
      </form>}
    </>}
  </main>;
}
