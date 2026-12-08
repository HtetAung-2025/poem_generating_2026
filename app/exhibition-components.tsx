// Exhibition components extracted from experience-parts.tsx
// These are still needed for the second-chapter and student booth views

"use client";

import { useState } from "react";
import type { Student, Visit } from "@/lib/visit-types";
import { useStudents } from "./use-students";
import { Icon } from "./visual";

export function StudentBooths({ studentCode }: { studentCode: string }) {
  const { students, loading, error } = useStudents();
  const [code, setCode] = useState(studentCode);
  const selected = students.find((student) => student.code === code) ?? students[0];

  function selectBooth(next: string) {
    setCode(next);
    window.history.replaceState(null, "", "?view=students&student=" + next);
  }

  return <>
    <div className="subpage-heading">
      <p className="eyebrow"><Icon name="people" size={17}/>Webデザイン学生展示</p>
      <h1>学生ブース</h1>
      <p>{loading ? "学生ブースを読み込んでいます。" :
        `${students.length}人分のブースから、発表を聞いた学生のQRコードを開けます。`}</p>
    </div>
    {error ? <p className="feedback" role="alert">{error}</p> : selected ? <>
      <label className="booth-picker">
        ブースを選ぶ
        <select value={selected.code} onChange={(event) => selectBooth(event.currentTarget.value)}>
          {students.map((student) => <option key={student.code} value={student.code}>{student.name}</option>)}
        </select>
      </label>
      <StudentCard student={selected}/>
    </> : null}
  </>;
}

function StudentCard({ student }: { student: Student }) {
  return <div className="student-card">
    <p className="student-name">{student.name}</p>
    <p className="student-code">{student.code}</p>
  </div>;
}

export function VisitPass({ visit, destination = "booth" }: { visit: Visit; destination?: "booth" | "second" }) {
  return <div className="visit-pass">
    <div className="visit-pass-code">{visit.code}</div>
    <p className="visit-pass-name">{visit.name}</p>
  </div>;
}

export function BlankState({ onRetry, error }: { onRetry: () => void; error: string }) {
  return <div className="blank-state">
    <p className="error">{error}</p>
    <button className="text-button" type="button" onClick={onRetry}>もう一度試す</button>
  </div>;
}
