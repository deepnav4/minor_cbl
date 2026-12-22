"use client";
import Link from "next/link";
import { notFound } from "next/navigation";
import { use, useState } from "react";
import { ProficiencyChart, QuadrantTrendChart } from "@/components/charts";
import { DeleteSubject } from "@/components/delete-subject";
import { formatDate, Loading, Meter, ProgressBar, QuadrantBar, QuadrantLegend, Stat, StatStrip } from "@/components/ui";
import { formatDuration, subjectProficiency, topicStandings } from "@/lib/cbl";
import { ensureMaterial } from "@/lib/generate";
import { useStore } from "@/lib/store";

export default function SubjectDashboard({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ thanks?: string }>;
}) {
  const { id } = use(params);
  const { thanks } = use(searchParams);
  const state = useStore();
  const [deleting, setDeleting] = useState(false);
  if (deleting) return null;
  if (!state) return <Loading />;

  const subject = state.subjects.find((s) => s.id === id);
  if (!subject) notFound();

  const reports = state.reports.filter((r) => r.subjectId === id);
  const studiedIds = state.studied[id] ?? [];
  const standings = topicStandings(subject, reports, studiedIds);
  const proficiency = subjectProficiency(standings);
  const ranked = reports.length > 0;
  const studyPct = subject.pages.length ? Math.round((studiedIds.length / subject.pages.length) * 100) : 0;
  const thanksReport = thanks ? reports.find((r) => r.id === thanks) : undefined;
  const canStudy = subject.pages.length > 0;
  const canQuiz = subject.topics.length > 0 && (!!subject.syllabus || subject.questions.length > 0);

  // Study material generation (subjects made from a syllabus).
  const pageTopics = new Set(subject.pages.map((p) => p.topicId));
  const writing = new Set(state.generating[id] ?? []);
  const failed = subject.failedTopics ?? {};
  const failedCount = Object.keys(failed).filter((t) => !pageTopics.has(t)).length;
  const generatingMaterial = !!subject.syllabus && pageTopics.size < subject.topics.length;
  const genPct = subject.topics.length ? Math.round((pageTopics.size / subject.topics.length) * 100) : 0;
  const topicStatus = (topicId: string) =>
    pageTopics.has(topicId) ? "done" : writing.has(topicId) ? "writing" : failed[topicId] ? "failed" : "queued";

  const trend = reports.map((r, i) => ({ label: `#${i + 1}`, proficiency: r.proficiency, accuracy: r.accuracy }));
  const quadTrend = reports.map((r, i) => ({ label: `#${i + 1}`, ...r.quadrants }));
  const leftToStudy = subject.topics.filter((t) => {
    const pages = subject.pages.filter((p) => p.topicId === t.id);
    return pages.some((p) => !studiedIds.includes(p.id));
  });

  // Syllabus tree (or a flat "Topics" unit for subjects without one). Tree topics map to subject.topics by order.
  const tree = subject.syllabus ?? { subject: "", units: [{ title: "Topics", topics: subject.topics.map((t) => ({ title: t.name, subtopics: [] })) }] };
  const byTopicId = new Map(standings.map((t) => [t.topicId, t]));
  let flat = 0;
  const units = tree.units.map((u) => ({
    ...u,
    topics: u.topics.map((t) => {
      const topicId = subject.topics[flat++]?.id ?? "";
      return { ...t, topicId, standing: byTopicId.get(topicId) };
    }),
  }));
  const latest = reports[reports.length - 1];

  return (
    <>
      {thanksReport ? (
        <div className="banner banner-success">
          <strong>Thanks for completing the quiz!</strong> Your report is ready: {thanksReport.proficiency}% proficiency, {thanksReport.accuracy}% accuracy.{" "}
          <Link href={`/reports/${thanksReport.id}`}>View detailed report →</Link>
        </div>
      ) : null}

      <div className="page-head">
        <div>
          <div className="crumbs">
            <Link href="/">Dashboard</Link> / {subject.name}
          </div>
          <h1>{subject.name}</h1>
          <p className="small" title={subject.source.filename}>
            From {subject.source.type === "pdf" ? "PDF" : "syllabus image"} · {subject.syllabus ? `${tree.units.length} units · ` : ""}
            {subject.topics.length} topics · added{" "}
            {formatDate(subject.createdAt)}
          </p>
        </div>
        <div className="stack" style={{ gap: 6, alignItems: "flex-end" }}>
          <div className="row">
            <DeleteSubject subject={subject} reportCount={reports.length} onDeleting={() => setDeleting(true)} />
            {canStudy ? (
              <Link href={`/subjects/${id}/study`} className="btn">
                Study
              </Link>
            ) : (
              <button className="btn" disabled>Study</button>
            )}
            {canQuiz ? (
              <Link href={`/subjects/${id}/quiz`} className="btn btn-primary">
                {ranked ? "Take a quiz" : "Take first test"}
              </Link>
            ) : (
              <button className="btn btn-primary" disabled>Take first test</button>
            )}
          </div>
          {!canStudy && generatingMaterial ? <span className="small muted">Study opens as soon as the first topic is ready</span> : null}
        </div>
      </div>

      {generatingMaterial ? (
        <div className="card gen-strip">
          <div className="row between">
            <span>
              <strong>{writing.size ? "Writing study material" : failedCount ? "Study material paused" : "Preparing study material"}</strong>
              <span className="muted"> · {pageTopics.size} of {subject.topics.length} topics ready</span>
            </span>
            <span className="row" style={{ gap: 12 }}>
              {failedCount ? (
                <>
                  <span className="small bad">{failedCount} failed</span>
                  <button className="btn btn-sm" onClick={() => ensureMaterial(id, { retryFailed: true })}>
                    Retry
                  </button>
                </>
              ) : null}
              <strong>{genPct}%</strong>
            </span>
          </div>
          <ProgressBar value={genPct} />
          <div className="small muted gen-now">
            {writing.size
              ? `Now writing: ${subject.topics.filter((t) => writing.has(t.id)).map((t) => t.name).join(" · ")}`
              : failedCount
                ? `Last error: ${Object.values(failed)[0]}`
                : "Starting…"}
          </div>
        </div>
      ) : null}

      <StatStrip>
        <Stat label="Proficiency" value={proficiency === null ? "—" : `${proficiency}%`} sub={ranked ? "average of tested topics" : "not tested yet"} />
        <Stat label="Studied" value={`${studyPct}%`} sub={`${studiedIds.length} of ${subject.pages.length} pages`} />
        <Stat label="Quizzes taken" value={reports.length} sub={latest ? `last on ${formatDate(latest.createdAt)}` : "none yet"} />
        <Stat label="Misconceptions" value={latest ? latest.quadrants.misinformed : "—"} sub="confident but wrong, latest quiz" />
      </StatStrip>

      <div className={`subject-panes ${generatingMaterial ? "with-gen" : ""}`}>
        <div className="card pane">
          <div className="card-head">
            <div>
              <h2>Syllabus</h2>
              <p>{tree.subject || `${subject.topics.length} topics`}</p>
            </div>
          </div>
          <div className="pane-body">
            {units.map((u, i) => (
              <details key={`${i}-${u.title}`} className="syllabus-unit" open>
                <summary>
                  <span>{u.title}</span>
                  <span className="muted small">{u.topics.length}</span>
                </summary>
                <ul>
                  {u.topics.map((t, j) => (
                    <li key={`${j}-${t.title}`} className={`topic-${topicStatus(t.topicId)}`}>
                      <div className="syllabus-topic">
                        {pageTopics.has(t.topicId) ? (
                          <Link href={`/subjects/${id}/study?topic=${t.topicId}`}>{t.title}</Link>
                        ) : (
                          <span>{t.title}</span>
                        )}
                        {generatingMaterial && !pageTopics.has(t.topicId) ? (
                          <span className="small muted">{topicStatus(t.topicId) === "writing" ? "writing…" : topicStatus(t.topicId)}</span>
                        ) : null}
                        {t.standing?.proficiency != null ? <span className="small muted">{t.standing.proficiency}%</span> : null}
                      </div>
                      {t.subtopics.length ? <div className="small muted">{t.subtopics.join(" · ")}</div> : null}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </div>

        <div className="card pane">
          <div className="card-head">
            <div>
              <h2>Topic rankings</h2>
              <p>
                {ranked
                  ? "Weakest topics first"
                  : "Take the first test to rank your topics"}
              </p>
            </div>
            {ranked ? <QuadrantLegend /> : null}
          </div>
          <div className="pane-body">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th style={{ width: 36 }}>#</th>
                  <th>Topic</th>
                  <th style={{ width: "22%" }}>Proficiency</th>
                  <th style={{ width: "17%" }}>Last result</th>
                  <th style={{ width: 126 }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((t, i) => (
                  <tr key={t.topicId}>
                    <td className="muted">{ranked ? i + 1 : "—"}</td>
                    <td>
                      <strong>{t.name}</strong>
                      {subject.pages.length ? <div className="small muted">{Math.round(t.studied * 100)}% studied</div> : null}
                    </td>
                    <td>
                      {t.proficiency === null ? (
                        <span className="muted">—</span>
                      ) : (
                        <Meter value={t.proficiency} />
                      )}
                    </td>
                    <td>{t.latest ? <QuadrantBar counts={t.latest.quadrants} /> : <span className="muted small">—</span>}</td>
                    <td>
                      {t.proficiency === null ? (
                        <span className="badge">Not tested</span>
                      ) : t.latest && t.latest.quadrants.misinformed > 0 ? (
                        <span className="badge q-misinformed">Fix misconceptions</span>
                      ) : t.proficiency >= 80 ? (
                        <span className="badge q-mastery">Mastered</span>
                      ) : t.proficiency >= 50 ? (
                        <span className="badge q-doubt">Building</span>
                      ) : (
                        <span className="badge q-uninformed">Needs work</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {ranked ? (
        <div className="grid grid-2" style={{ marginBottom: 20 }}>
          <div className="card">
            <div className="card-head">
              <div>
                <h2>Improvement</h2>
                <p>Proficiency and plain accuracy per quiz</p>
              </div>
            </div>
            <ProficiencyChart
              data={trend}
              series={[
                { key: "proficiency", name: "Proficiency" },
                { key: "accuracy", name: "Accuracy" },
              ]}
            />
          </div>
          <div className="card">
            <div className="card-head">
              <div>
                <h2>Knowledge quadrants</h2>
                <p>Your answers in each quiz, by type</p>
              </div>
            </div>
            <QuadrantTrendChart data={quadTrend} />
          </div>
        </div>
      ) : null}

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Reports</h2>
              <p>Open one to review every answer</p>
            </div>
          </div>
          {reports.length ? (
            <table className="table table-click">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Proficiency</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {[...reports].reverse().map((r) => (
                  <tr key={r.id}>
                    <td><Link href={`/reports/${r.id}`}>{formatDate(r.createdAt)}</Link></td>
                    <td className="muted">{r.kind === "diagnostic" ? "Diagnostic" : "Practice"}</td>
                    <td><strong>{r.proficiency}%</strong></td>
                    <td>{formatDuration(r.totalTimeSec)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty">No reports yet.</div>
          )}
        </div>
        <div className="card">
          <div className="card-head">
            <div>
              <h2>Still to study</h2>
              <p>Topics with unread pages</p>
            </div>
            {canStudy ? <Link href={`/subjects/${id}/study`} className="small">Open study →</Link> : null}
          </div>
          {leftToStudy.length ? (
            <ul className="plain-list">
              {leftToStudy.map((t) => (
                <li key={t.id}><Link href={`/subjects/${id}/study?topic=${t.id}`}>{t.name}</Link></li>
              ))}
            </ul>
          ) : (
            <div className="empty">{canStudy ? "All content studied." : "No content yet."}</div>
          )}
        </div>
      </div>
    </>
  );
}
