// On Forms, Joining forms: a word on the stroke that lengthens a join, and the way to the page that makes it.

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useT } from '../fontlab/i18n';
import { Button } from '../components/UIComponents';
import { Card } from './pageBits';

const STRETCHES = ['Arab', 'Syrc', 'Nkoo'];
const KashidaLink = ({ script, page, onOpen }) => {
  const t = useT(); if (page !== 'joining' || !STRETCHES.includes(script)) return null;
  return <Card title={t('Kashida')} text={t('The stroke ـ that lengthens a join, short or as one long curve. It is made on a page of its own.')}><Button size="sm" variant="secondary" onClick={onOpen}>{t('Open Kashida')} <ArrowRight size={13} /></Button></Card>;
};
export default KashidaLink;
