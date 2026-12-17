import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ConfigProvider, theme as antdTheme } from "antd";
import { SquadProvider, useSquad } from "./state.jsx";
import Layout from "./components/Layout.jsx";
import Home from "./pages/Home.jsx";
import Learn from "./pages/Learn.jsx";
import {
  DoubtsPage, GamesPage, MockPage, NotFoundPage, PapersPage,
  PaperViewerPage, PracticePage, TeacherPage, TutorPage,
} from "./pages/Pages.jsx";

/* The Success Squad with Abhishek Sir — full redesign 2026-12-14.
   Colour worlds per page/subject, Archivo + Baloo 2 display, physical cards.
   Libraries, all really used and rethemed to the same tokens:
   daisyUI (base/buttons/badges/themes), Ant Design (teacher + mock tables),
   HeroUI v3 (library + tutor cards), coss ui (Ctrl+K palette, avatar, button),
   AlignUI (doubt form). Real routes via react-router-dom. */

function Themed() {
  const { dark } = useSquad();
  return (
    <ConfigProvider theme={{
      algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
      token: {
        colorPrimary: dark ? "var(--marigold)" : "var(--rani)",
        colorBgContainer: dark ? "#171d24" : "var(--paper-white)",
        colorText: dark ? "#f5f2e8" : "var(--ink-fixed)",
        colorBorder: dark ? "#2c3642" : "var(--ink-fixed)",
        borderRadius: 12,
        fontFamily: "Hind, 'Noto Sans Devanagari', sans-serif",
        fontSize: 16,
      },
    }}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="/learn" element={<Learn />} />
          <Route path="/practice" element={<PracticePage />} />
          <Route path="/mock-test" element={<MockPage />} />
          <Route path="/papers" element={<PapersPage />} />
          <Route path="/papers/view" element={<PaperViewerPage />} />
          <Route path="/games" element={<GamesPage />} />
          <Route path="/tutor" element={<TutorPage />} />
          <Route path="/doubts" element={<DoubtsPage />} />
          <Route path="/teacher" element={<TeacherPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </ConfigProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <SquadProvider>
        <Themed />
      </SquadProvider>
    </BrowserRouter>
  );
}
