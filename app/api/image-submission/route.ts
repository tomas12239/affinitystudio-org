import { NextRequest } from 'next/server';
import { lookupGenerationSubmission } from '@/lib/generation-submission-lookup';
export const dynamic = 'force-dynamic';
export const GET = (request: NextRequest) => lookupGenerationSubmission(request, 'image');
