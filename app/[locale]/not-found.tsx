'use client'



import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { Metadata } from 'next'
import Head from 'next/head'

export const metadata: Metadata = {
  title: 'Page Not Found - AffinityStudio',
  description: 'The page you are looking for does not exist.',
  robots: {
    index: false,
    follow: true,
  },
}

export default function NotFound() {
  return (
    <>
      <Head>
        <title>Page Not Found - AffinityStudio</title>
        <meta name="description" content="The page you are looking for does not exist." />
        <meta name="robots" content="noindex, nofollow" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "WebPage",
              "name": "Page Not Found",
              "description": "The page you are looking for does not exist",
              "url": typeof window !== 'undefined' ? window.location.href : '',
            })
          }}
        />
      </Head>
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-50 to-white">
        <div className="text-center px-6 py-12 max-w-md mx-auto">
          <div className="mb-8">
            <div className="text-8xl font-bold text-slate-300 mb-4">404</div>
            <h1 className="text-2xl font-bold text-slate-900 mb-4">Page Not Found</h1>
            <p className="text-slate-600 mb-8">
              The page you're looking for doesn't exist or has been moved.
            </p>
          </div>
          <div className="space-y-4">
            <Link href="/">
              <Button className="w-full">
                <span>Go to AffinityStudio</span>
              </Button>
            </Link>
            <Button variant="outline" className="w-full" onClick={() => window.history.back()}>
              <span>Go back</span>
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
