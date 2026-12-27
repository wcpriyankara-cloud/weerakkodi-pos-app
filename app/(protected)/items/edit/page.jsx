'use client';

import React, { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import ItemFormPage from '@/components/items/ItemFormPage';

function EditItemContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const itemId = searchParams?.get('id') || '';

  return (
    <ItemFormPage
      mode="edit"
      itemId={itemId}
      id={itemId}
      onSuccess={() => router.push('/items')}
      onCancel={() => router.push('/items')}
    />
  );
}

export default function EditItemPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center p-6">
          <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin mr-3"></div>
          <span className="font-medium text-slate-200">භාණ්ඩ විස්තර Form එක සූදානම් වෙමින් පවතී...</span>
        </div>
      }
    >
      <EditItemContent />
    </Suspense>
  );
}