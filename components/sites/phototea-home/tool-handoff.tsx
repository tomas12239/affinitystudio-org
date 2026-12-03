"use client";

import { createContext } from "react";
import type { ImageToVideoHandoff } from "@/components/image-result-actions";

export const HomeToolHandoffContext = createContext<((value: ImageToVideoHandoff) => void) | undefined>(undefined);
