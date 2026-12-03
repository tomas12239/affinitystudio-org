import VideoHistoryCard from "@/components/video-history/video-card";
import { getVideoTasksByUserUuid } from "@/models/video-task";
import { getUserUuid } from "@/services/user";
import { after } from "next/server";
import { reconcileVisibleAgnesTask } from "@/services/agnes-video-reconciler";

export default async function MyVideosPage() {
  const userUuid = await getUserUuid();
  const tasks = userUuid ? await getVideoTasksByUserUuid(userUuid) : [];
  if (tasks.length) {
    after(() => reconcileVisibleAgnesTask(tasks));
  }
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-bold">My Videos</h1>
      {tasks.length ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tasks.map((task) => <VideoHistoryCard key={task.id} task={task} />)}
        </div>
      ) : (
        <p className="text-muted-foreground">Your generated videos will appear here.</p>
      )}
    </div>
  );
}
