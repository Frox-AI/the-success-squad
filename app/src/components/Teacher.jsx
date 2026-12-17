import { useEffect, useState } from "react";
import { Table, Statistic, Row, Col } from "antd";
import { api } from "../lib/api.js";

/* Teacher's register: Ant Design Table (row selection, filter, sorter,
   pagination, bordered, medium density) per official antd Table docs.
   Counts are computed from the API, never typed in. */
export default function Teacher({ lang }) {
  const [meta, setMeta] = useState(null);
  const [stats, setStats] = useState(null);
  const [selected, setSelected] = useState([]);

  useEffect(() => {
    api("/api/questions/meta").then(setMeta).catch(() => {});
    api("/api/stats").then(setStats).catch(() => {});
  }, []);
  if (!meta || !stats) return <p>…</p>;

  const rows = Object.entries(meta.bySubject).map(([subject, count]) => ({ key: subject, subject, count }));

  return (
    <div>
      <Row gutter={[16, 16]} className="mb-6">
        <Col xs={12} md={6}><Statistic title={lang === "hi" ? "प्रश्न" : "Questions"} value={stats.questions} /></Col>
        <Col xs={12} md={6}><Statistic title={lang === "hi" ? "हिंदी में" : "With Hindi"} value={meta.hindi} /></Col>
        <Col xs={12} md={6}><Statistic title={lang === "hi" ? "सैंपल पेपर" : "Sample papers"} value={stats.papers} /></Col>
        <Col xs={12} md={6}><Statistic title={lang === "hi" ? "प्रतीक्षित संदेह" : "Doubts waiting"} value={stats.doubtsWaiting} /></Col>
      </Row>
      <Table
        size="medium" bordered
        title={() => <strong>{lang === "hi" ? "विषयवार प्रश्न: शिक्षक रजिस्टर" : "Questions by subject: teacher's register"}</strong>}
        footer={() => `${selected.length} subject(s) ticked, counts computed live from /api/questions/meta`}
        rowSelection={{ selectedRowKeys: selected, onChange: setSelected }}
        pagination={{ pageSize: 8 }}
        dataSource={rows}
        columns={[
          { title: "Subject", dataIndex: "subject", sorter: (a, b) => a.subject.localeCompare(b.subject),
            filters: rows.map((r) => ({ text: r.subject, value: r.subject })), onFilter: (v, r) => r.subject === v },
          { title: "Questions", dataIndex: "count", sorter: (a, b) => a.count - b.count, defaultSortOrder: "descend" },
          { title: "Share", render: (_, r) => `${Math.round((r.count / meta.total) * 100)}%` },
        ]}
        summary={(pageRows) => (
          <Table.Summary.Row>
            <Table.Summary.Cell index={0}><strong>Total</strong></Table.Summary.Cell>
            <Table.Summary.Cell index={1}><strong>{pageRows.reduce((s, r) => s + r.count, 0)}</strong></Table.Summary.Cell>
            <Table.Summary.Cell index={2} />
          </Table.Summary.Row>
        )}
      />
      <p className="mt-5"><span className="sticker" style={{ background: "var(--marigold)", color: "var(--ink-fixed)" }}>{lang === "hi" ? "यह केवल झलक है: असली डैशबोर्ड लॉगिन के बाद" : "preview only: the real dashboard needs teacher login"}</span></p>
    </div>
  );
}
