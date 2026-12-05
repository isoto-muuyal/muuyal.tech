import { useEffect, useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toSiteData, type SiteData } from "@/contexts/site-content-context";
import { SERVICE_COLORS, SERVICE_ICONS, type SiteContent } from "@shared/site-content";
import AdminLayout from "./admin-layout";
import { useResetSection, useSaveSection, useSiteContentQuery, useUnsavedChangesWarning } from "./admin-api";
import { ObjectFields, ObjectListEditor, type FieldSpec } from "./fields";
import SitePreview from "./site-preview";

type Company = SiteContent["company"];
type Service = SiteContent["services"][number];
type Project = SiteContent["projects"][number];
type TeamMember = SiteContent["team"][number];
type Technology = SiteContent["technologies"][number];

const ID_HELP = "Lowercase letters, numbers and dashes. Used in URLs and to link translations.";

const companyFields: FieldSpec<Company>[] = [
  { key: "name", label: "Company name", kind: "text" },
  { key: "location", label: "Location", kind: "text" },
  { key: "tagline", label: "Tagline", kind: "textarea" },
  { key: "description", label: "Description", kind: "textarea" },
  { key: "email", label: "Email", kind: "text" },
  { key: "phone", label: "Phone", kind: "text" },
  { key: "whatsapp", label: "WhatsApp", kind: "text" },
  { key: "linkedin", label: "LinkedIn URL", kind: "url" },
];

const serviceFields: FieldSpec<Service>[] = [
  { key: "id", label: "ID", kind: "text", help: ID_HELP },
  { key: "title", label: "Title (fallback)", kind: "text", help: "Shown when no translation exists for this ID." },
  { key: "icon", label: "Icon", kind: "select", options: SERVICE_ICONS },
  { key: "color", label: "Color", kind: "select", options: SERVICE_COLORS },
  { key: "description", label: "Description (fallback)", kind: "textarea" },
  { key: "features", label: "Features (fallback)", kind: "list" },
];

const projectFields: FieldSpec<Project>[] = [
  { key: "id", label: "ID", kind: "text", help: ID_HELP },
  { key: "name", label: "Name", kind: "text" },
  { key: "featured", label: "Featured (large card with image)", kind: "switch" },
  { key: "image", label: "Image URL", kind: "url", optional: true },
  { key: "description", label: "Description", kind: "textarea" },
  { key: "technologies", label: "Technologies", kind: "list" },
  { key: "problem", label: "Problem", kind: "textarea", optional: true },
  { key: "solution", label: "Solution", kind: "textarea", optional: true },
  { key: "results", label: "Results", kind: "textarea", optional: true },
  { key: "githubUrl", label: "GitHub URL", kind: "url", optional: true },
];

const teamFields: FieldSpec<TeamMember>[] = [
  { key: "id", label: "ID", kind: "text", help: ID_HELP },
  { key: "name", label: "Name", kind: "text" },
  { key: "role", label: "Role", kind: "text" },
  { key: "image", label: "Photo URL", kind: "url" },
  { key: "bio", label: "Bio", kind: "textarea" },
  { key: "linkedin", label: "LinkedIn URL", kind: "url" },
  { key: "github", label: "GitHub URL", kind: "url" },
];

const technologyFields: FieldSpec<Technology>[] = [
  { key: "name", label: "Name", kind: "text" },
  { key: "icon", label: "Icon class", kind: "text" },
  { key: "color", label: "Color class", kind: "text" },
];

function newId(prefix: string, index: number) {
  return `${prefix}-${Date.now().toString(36)}-${index}`;
}

export default function ContentEditor() {
  const query = useSiteContentQuery();
  const save = useSaveSection("content");
  const reset = useResetSection("content");

  const saved = useMemo<SiteData | null>(() => (query.data ? toSiteData(query.data) : null), [query.data]);
  const [draft, setDraft] = useState<SiteContent | null>(null);

  useEffect(() => {
    if (saved) {
      setDraft(saved.content);
    }
  }, [saved]);

  const dirty = useMemo(
    () => Boolean(saved && draft && JSON.stringify(saved.content) !== JSON.stringify(draft)),
    [saved, draft],
  );
  useUnsavedChangesWarning(dirty);

  if (query.isLoading || !saved || !draft) {
    return <p className="p-6 text-sm text-slate-500">{query.error ? "Failed to load content." : "Loading…"}</p>;
  }

  const update = <K extends keyof SiteContent>(key: K, value: SiteContent[K]) => setDraft({ ...draft, [key]: value });
  const previewData: SiteData = { content: draft, locales: saved.locales };

  return (
    <AdminLayout
      active="/admin/content"
      title="Front page"
      description="Company details, services, projects, team and technologies. Section titles and other text live in Translations."
      dirty={dirty}
      saving={save.isPending || reset.isPending}
      status={query.data?.updatedAt ? `Last published ${new Date(query.data.updatedAt).toLocaleString()}` : "Using bundled defaults"}
      error={save.error ?? reset.error}
      onSave={() => save.mutate(draft)}
      onDiscard={() => setDraft(saved.content)}
      canReset={Boolean(query.data?.customized.content)}
      onReset={() => {
        if (window.confirm("Replace all front page content with the version bundled in the code?")) {
          reset.mutate();
        }
      }}
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Tabs defaultValue="company" className="min-w-0">
          <TabsList className="flex h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="company">Company</TabsTrigger>
            <TabsTrigger value="services">Services ({draft.services.length})</TabsTrigger>
            <TabsTrigger value="projects">Projects ({draft.projects.length})</TabsTrigger>
            <TabsTrigger value="team">Team ({draft.team.length})</TabsTrigger>
            <TabsTrigger value="technologies">Technologies ({draft.technologies.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="company" className="rounded-lg border border-slate-200 bg-white p-4">
            <ObjectFields value={draft.company} fields={companyFields} onChange={(next) => update("company", next)} />
          </TabsContent>

          <TabsContent value="services">
            <ObjectListEditor
              items={draft.services}
              fields={serviceFields}
              itemLabel="service"
              itemTitle={(item) => item.title}
              onChange={(next) => update("services", next)}
              createItem={(index) => ({
                id: newId("service", index),
                title: "New service",
                icon: SERVICE_ICONS[0],
                color: SERVICE_COLORS[0],
                description: "",
                features: [],
              })}
            />
          </TabsContent>

          <TabsContent value="projects">
            <ObjectListEditor
              items={draft.projects}
              fields={projectFields}
              itemLabel="project"
              itemTitle={(item) => `${item.featured ? "★ " : ""}${item.name}`}
              onChange={(next) => update("projects", next)}
              createItem={(index) => ({
                id: newId("project", index),
                name: "New project",
                description: "",
                technologies: [],
              })}
            />
          </TabsContent>

          <TabsContent value="team">
            <ObjectListEditor
              items={draft.team}
              fields={teamFields}
              itemLabel="team member"
              itemTitle={(item) => (item.role ? `${item.name} — ${item.role}` : item.name)}
              onChange={(next) => update("team", next)}
              createItem={(index) => ({
                id: newId("member", index),
                name: "New member",
                role: "",
                bio: "",
                image: "",
                linkedin: "",
                github: "",
              })}
            />
          </TabsContent>

          <TabsContent value="technologies">
            <ObjectListEditor
              items={draft.technologies}
              fields={technologyFields}
              itemLabel="technology"
              itemTitle={(item) => item.name}
              onChange={(next) => update("technologies", next)}
              createItem={() => ({ name: "New technology", icon: "", color: "" })}
            />
          </TabsContent>
        </Tabs>

        <div className="h-[70vh] lg:sticky lg:top-24 lg:h-[calc(100vh-7rem)]">
          <SitePreview data={previewData} />
        </div>
      </div>
    </AdminLayout>
  );
}
