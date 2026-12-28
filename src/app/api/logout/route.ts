import { api } from "@/lib/access";
import { endSession } from "@/lib/auth";

export const POST = () => api(endSession);
