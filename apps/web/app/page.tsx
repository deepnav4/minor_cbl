"use client";
import Link from "next/link";
import { ProficiencyChart } from "@/components/charts";
import { formatDate, Loading, ProgressBar, QuadrantBar, QuadrantLegend, Stat, StatStrip } from "@/components/ui";
import { subjectProficiency, topicStandings } from "@/lib/cbl";
import { needsMaterial } from "@/lib/generate";
import { useStore } from "@/lib/store";

export default function Dashboard() {
  const state = useStore();
  if (!state) return <Loading />;

  const { subjects, reports, studied } = state;

  const rows = subjects.map((s) => {
    const subjectReports = reports.filter((r) => r.subjectId === s.id);
    const standings = topicStandings(s, subjectReports, studied[s.id] ?? []);
    const studyPct = s.pages.length ? Math.round(((studied[s.id] ?? []).length / s.pages.length) * 100) : 0;
    return {
      subject: s,
      reports: subjectReports,
      proficiency: subjectProficiency(standings),
      mastered: standings.filter((t) => (t.proficiency ?? 0) >= 80).length,
      studyPct,
    };
  });

  const ranked = rows.filter((r) => r.proficiency !== null);
  const avg = ranked.length ? Math.round(ranked.reduce((s, r) => s + (r.proficiency ?? 0), 0) / ranked.length) : null;

  // One point per quiz, one line per subject.
  const chartSeries = subjects.filter((s) => reports.some((r) => r.subjectId === s.id)).map((s) => ({ key: s.id, name: s.name }));
  const chartData = reports.map((r) => {
    const point: Record<string, string | number | null> = { label: formatDate(r.createdAt).replace(/ \d{4}$/, "") };
    for (const s of chartSeries) point[s.key] = s.key === r.subjectId ? r.proficiency : null;
    return point;
  });
  const subjectName = (id: string) => subjects.find((s) => s.id === id)?.name ?? id;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p>Your subjects and how well you know them.</p>
        </div>
        <Link href="/subjects/new" className="btn btn-primary">
          Add subject
        </Link>
      </div>

      <StatStrip>
        <Stat label="Subjects" value={subjects.length} sub={`${ranked.length} tested`} />
        <Stat label="Quizzes taken" value={reports.length} sub={reports.length ? `last on ${formatDate(reports[reports.length - 1].createdAt)}` : "none yet"} />
        <Stat label="Average proficiency" value={avg === null ? "—" : `${avg}%`} sub="across tested subjects" />
        <Stat label="Topics mastered" value={rows.reduce((s, r) => s + r.mastered, 0)} sub="80% or higher" />
      </StatStrip>

      <h2 className="section-title">Subjects</h2>
      {rows.length === 0 ? (
        <div className="card empty">
          <h2>No subjects yet</h2>
          <p>Add a photo of your syllabus to get study notes and quizzes.</p>
          <Link href="/subjects/new" className="btn btn-primary">Add your first subject</Link>
        </div>
      ) : null}
      <div className="grid grid-2 section">
        {rows.map(({ subject, reports: rs, proficiency, studyPct }) => {
          const last = rs[rs.length - 1];
          return (
            <Link key={subject.id} href={`/subjects/${subject.id}`} className="card card-link">
              <div className="card-head">
                <div>
                  <h2>{subject.name}</h2>
                  <p>
                    {subject.source.type === "pdf" ? "From PDF" : "From syllabus image"} · {subject.topics.length} topics
                  </p>
                </div>
                {proficiency === null ? (
                  <span className="small muted">Not tested yet</span>
                ) : (
                  <span className="score">{proficiency}%</span>
                )}
              </div>
              <div className="stack">
                {needsMaterial(subject) ? (
                  <div>
                    <div className="row between small muted" style={{ marginBottom: 6 }}>
                      <span>
                        {(state.generating[subject.id] ?? []).length ? "Writing study material" : "Study material"} ·{" "}
                        {subject.pages.length}/{subject.topics.length} topics
                      </span>
                      <span>{Math.round((subject.pages.length / subject.topics.length) * 100)}%</span>
                    </div>
                    <ProgressBar value={(subject.pages.length / subject.topics.length) * 100} color="var(--doubt)" />
                  </div>
                ) : null}
                <div>
                  <div className="row between small muted" style={{ marginBottom: 6 }}>
                    <span>Study progress</span>
                    <span>{studyPct}%</span>
                  </div>
                  <ProgressBar value={studyPct} />
                </div>
                <div>
                  <div className="row between small muted" style={{ marginBottom: 6 }}>
                    <span>Latest quiz</span>
                    <span>{last ? `${formatDate(last.createdAt)} · ${rs.length} taken` : "No quiz yet"}</span>
                  </div>
                  {last ? <QuadrantBar counts={last.quadrants} /> : <QuadrantBar counts={{ mastery: 0, doubt: 0, misinformed: 0, uninformed: 0 }} />}
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {reports.length ? (
        <div className="card section">
          <div className="card-head">
            <div>
              <h2>Proficiency over time</h2>
              <p>Score per quiz, adjusted for confidence</p>
            </div>
          </div>
          <ProficiencyChart data={chartData} series={chartSeries} />
        </div>
      ) : null}

      <div className="card">
        <div className="card-head">
          <div>
            <h2>Reports</h2>
            <p>Open one to review every answer. <Link href="/about">What do the colours mean?</Link></p>
          </div>
          <QuadrantLegend />
        </div>
        {reports.length ? (
          <div className="table-wrap">
            <table className="table table-click">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Subject</th>
                  <th>Type</th>
                  <th>Accuracy</th>
                  <th>Proficiency</th>
                  <th style={{ width: "26%" }}>Answers</th>
                </tr>
              </thead>
              <tbody>
                {[...reports].reverse().map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/reports/${r.id}`}>{formatDate(r.createdAt)}</Link></td>
                    <td>{subjectName(r.subjectId)}</td>
                    <td className="muted">{r.kind === "diagnostic" ? "Diagnostic" : "Practice"}</td>
                    <td>{r.accuracy}%</td>
                    <td><strong>{r.proficiency}%</strong></td>
                    <td><QuadrantBar counts={r.quadrants} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">No reports yet. They appear here after your first quiz.</div>
        )}
      </div>
    </>
  );
}
