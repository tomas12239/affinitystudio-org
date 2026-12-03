"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Heart, Calendar, Copy } from "lucide-react";
import { Link } from "@/i18n/routing";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface ShowcaseItem {
  title: string;
  description: string;
  category: string;
  prompt: string;
  likes: number;
  date: string;
  image: string;
}

interface ShowcaseGalleryProps {
  showcaseData: {
    filters: Record<string, string>;
    examples: ShowcaseItem[];
    gallery: {
      try_this: string;
      prompt_label: string;
    };
    load_more: string;
  };
}

export default function ShowcaseGallery({ showcaseData }: ShowcaseGalleryProps) {
  const [activeFilter, setActiveFilter] = useState('all');
  const [visibleItems, setVisibleItems] = useState(6);

  const filters = showcaseData?.filters || {};
  const examples: ShowcaseItem[] = showcaseData?.examples || [];

  const filteredExamples = examples.filter((item) => 
    activeFilter === 'all' || item.category.toLowerCase() === activeFilter.toLowerCase()
  );

  const displayedExamples = filteredExamples.slice(0, visibleItems);

  const handleLoadMore = () => {
    setVisibleItems(prev => Math.min(prev + 6, filteredExamples.length));
  };

  const handleCopyPrompt = async (prompt: string) => {
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success("Prompt copied to clipboard!");
    } catch (err) {
      toast.error("Failed to copy prompt");
    }
  };

  return (
    <>
      {/* Filter Section */}
      <section className="py-8 px-4 relative z-10">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-wrap justify-center gap-2 mb-8">
            {Object.entries(filters).map(([key, label]) => (
              <Button
                key={key}
                variant={activeFilter === key ? "default" : "outline"}
                size="sm"
                onClick={() => setActiveFilter(key)}
                className={cn(
                  "transition-all duration-200",
                  activeFilter === key 
                    ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg" 
                    : "border-amber-400/30 bg-card/50 text-muted-foreground hover:bg-card hover:text-foreground hover:border-amber-400/50 backdrop-blur-sm"
                )}
              >
                {label as string}
              </Button>
            ))}
          </div>
        </div>
      </section>

      {/* Gallery Section */}
      <section className="py-8 px-4 relative z-10">
        <div className="max-w-6xl mx-auto">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-12">
            {displayedExamples.map((item, index) => (
              <Card key={index} className="group overflow-hidden hover:shadow-xl transition-all duration-300 border border-amber-400/30 bg-card/80 backdrop-blur-sm hover:border-amber-400/50 hover:bg-card/90">
                <div className="relative">
                  <img
                    src={item.image}
                    alt={`${item.title} - AI generated ${item.category.toLowerCase()} by AffinityStudio`}
                    className="w-full h-64 object-cover group-hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  <div className="absolute bottom-4 left-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                    <Button 
                      size="sm" 
                      className="w-full bg-primary/90 text-primary-foreground hover:bg-primary shadow-lg"
                      onClick={() => handleCopyPrompt(item.prompt)}
                    >
                      <Copy className="w-4 h-4 mr-2" />
                      {showcaseData?.gallery?.try_this || "Try This"}
                    </Button>
                  </div>
                </div>
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-2">
                    <Badge variant="secondary" className="bg-amber-100/10 border-amber-400/30 text-amber-300">
                      {item.category}
                    </Badge>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Heart className="w-4 h-4" />
                        {item.likes}
                      </div>
                      <div className="flex items-center gap-1">
                        <Calendar className="w-4 h-4" />
                        {new Date(item.date).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                  <h2 className="text-lg font-semibold mb-2 text-foreground group-hover:text-amber-300 transition-colors">
                    {item.title}
                  </h2>
                  <p className="text-muted-foreground text-sm mb-3">
                    {item.description}
                  </p>
                  <div className="bg-muted/30 border border-amber-400/20 rounded-lg p-3">
                    <p className="text-xs text-muted-foreground mb-1">
                      {showcaseData?.gallery?.prompt_label || "Prompt:"}
                    </p>
                    <p className="text-sm text-foreground font-medium">
                      "{item.prompt}"
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Load More Button */}
          {visibleItems < filteredExamples.length && (
            <div className="text-center">
              <Button 
                onClick={handleLoadMore}
                variant="outline"
                size="lg"
                className="border-amber-400/30 bg-card/50 text-muted-foreground hover:bg-card hover:text-foreground hover:border-amber-400/50 backdrop-blur-sm shadow-lg transition-all duration-300"
              >
                <span>{showcaseData?.load_more || "Load More"}</span>
              </Button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
