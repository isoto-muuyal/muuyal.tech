import { Code, Bot, Brain, Users, Zap, Settings } from "lucide-react";
import { useSiteContent } from "@/contexts/site-content-context";
import { useLanguage } from "@/contexts/language-context";

const iconMap = {
  code: Code,
  robot: Bot,
  brain: Brain,
  users: Users,
  zap: Zap,
  settings: Settings,
};

const colorMap = {
  primary: "bg-primary",
  accent: "bg-accent",
  purple: "bg-purple-600",
  orange: "bg-orange-500",
  red: "bg-red-500",
  indigo: "bg-indigo-600",
};

export default function ServicesSection() {
  const contentData = useSiteContent();
  const { services } = contentData;
  const { t } = useLanguage();

  return (
    <section id="services" className="py-20 bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl font-bold text-foreground mb-4" data-testid="text-services-title">
            {t.services.title}
          </h2>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto" data-testid="text-services-description">
            {t.services.description}
          </p>
        </div>
        
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {services.map((service) => {
            const IconComponent = iconMap[service.icon as keyof typeof iconMap] ?? Code;
            const colorClass = colorMap[service.color as keyof typeof colorMap] ?? colorMap.primary;
            // Services added in the admin have no translation entry; fall back to the content text.
            const translated = (t.services as Record<string, unknown>)[service.id] as
              | { title?: string; description?: string; features?: string[] }
              | undefined;
            const serviceTranslation = {
              title: translated?.title ?? service.title,
              description: translated?.description ?? service.description,
              features: translated?.features ?? service.features,
            };
            
            return (
              <div 
                key={service.id}
                className="bg-card p-8 rounded-xl border border-border hover:shadow-lg transition-shadow"
                data-testid={`card-service-${service.id}`}
              >
                <div className={`w-12 h-12 ${colorClass} rounded-lg flex items-center justify-center mb-6`}>
                  <IconComponent className="text-white text-xl" />
                </div>
                <h3 className="text-xl font-semibold text-foreground mb-3" data-testid={`text-service-title-${service.id}`}>
                  {serviceTranslation.title}
                </h3>
                <p className="text-muted-foreground mb-4 leading-relaxed" data-testid={`text-service-description-${service.id}`}>
                  {serviceTranslation.description}
                </p>
                <ul className="text-sm text-muted-foreground space-y-1">
                  {serviceTranslation.features.map((feature: string, index: number) => (
                    <li key={index} data-testid={`text-service-feature-${service.id}-${index}`}>
                      • {feature}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
