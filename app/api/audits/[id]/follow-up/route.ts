import { followUp } from "@/lib/follow-up";
import { api } from "@/lib/http";

export const maxDuration = 60;
export const POST = api<{ id: string }>((_, { id }) => followUp(id));
