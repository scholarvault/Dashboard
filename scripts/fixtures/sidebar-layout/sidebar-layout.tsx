import React from "react";
import { createRoot } from "react-dom/client";
import { Sidebar, SidebarTrigger } from "@/components/hairline/sidebar";
import { FOOTER, navFor } from "@/shell/nav";
import "@/index.css";

function Fixture() {
  const [page, setPage] = React.useState("abstracts");
  return (
    <div className="h-app overflow-clip">
      <Sidebar
        label="Organizer navigation"
        sections={navFor("organizer", { admin: true })}
        footer={FOOTER}
        value={page}
        onValueChange={setPage}
        workspaces={[{ id: "organizer", name: "Organizer", detail: "Conferences you run" }]}
        workspace="organizer"
        user={{ name: "Test organizer", detail: "Gold plan" }}
        userMenu={[{ id: "profile", label: "Profile" }]}
        notice={<button type="button" className="h-[88px] [@media(max-height:780px)]:h-16 [@media(max-height:600px)]:hidden bg-accent rounded-xl">Seasonal notice</button>}
        onSearch={() => {}}
        searchLabel="Search workspace and help"
        drawerBelow={1024}
        className="h-full"
      >
        <header className="flex h-14 items-center">
          <SidebarTrigger />
          <output data-current-page>{page}</output>
        </header>
      </Sidebar>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
