// VideoEmbed.tsx — 매거진 영상 글의 플레이어(유튜브·인스타). #169
//
// 네이티브 플레이어 라이브러리를 새로 넣지 않고 이미 있는 WebView 로 공식 임베드를 띄운다 —
// 네이티브 모듈이 늘지 않아 빌드·심사 부담이 없다.
//
// 유튜브: iframe 을 HTML 로 감싸고 baseUrl 을 준다. 임베드를 uri 로 직접 열면 Referer 가 없어
//         "동영상 플레이어 구성 오류(153)"가 난다.
// 인스타: /embed/ 페이지를 그대로 열고, 높이는 페이지가 알려 주는 값으로 맞춘다(캡션 길이에 따라 다르다).
// 플레이어 밖으로 나가는 링크(로고·"인스타그램에서 보기")는 앱 안에서 열지 않고 해당 앱/브라우저로 넘긴다.
import React, {useMemo, useState} from 'react';
import {Linking, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions} from 'react-native';
import WebView from 'react-native-webview';
import {fontPercentage, heightPercentage, widthPercentage} from '../../assets/styles/FigmaScreen';
import {fonts, fontSize, night, spacing} from '../../lib/theme';

export type VideoSource =
  | {kind: 'youtube'; id: string; vertical: boolean; url: string}
  | {kind: 'instagram'; path: string; url: string};

const YOUTUBE =
  /^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/;
const INSTAGRAM = /^https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(p|reels?|tv)\/([A-Za-z0-9_-]+)/;

/** 서버가 정리해 준 링크를 해석한다. 모르는 형태면 null — 화면은 대표 이미지로 돌아간다. */
export function parseVideoUrl(url?: string | null): VideoSource | null {
  if (!url) {
    return null;
  }
  const yt = url.match(YOUTUBE);
  if (yt) {
    return {kind: 'youtube', id: yt[1], vertical: url.includes('/shorts/'), url};
  }
  const ig = url.match(INSTAGRAM);
  if (ig) {
    const kind = ig[1].startsWith('reel') ? 'reel' : ig[1];
    return {kind: 'instagram', path: `${kind}/${ig[2]}`, url};
  }
  return null;
}

/** 유튜브 iframe 이 Referer 로 쓸 출처. 앱 도메인이면 충분하다. */
const EMBED_BASE_URL = 'https://onz-cocktail.kr';

const youtubeHtml = (id: string) => `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}iframe{border:0;width:100%;height:100%}</style>
</head><body><iframe
 src="https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0&modestbranding=1"
 allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen
 referrerpolicy="strict-origin-when-cross-origin"></iframe></body></html>`;

// 인스타 임베드 페이지가 높이를 바꿀 때마다 RN 으로 알린다.
const REPORT_HEIGHT = `(function(){
  var last=0;
  function send(){var h=document.documentElement.scrollHeight||document.body.scrollHeight;
    if(h&&Math.abs(h-last)>4){last=h;window.ReactNativeWebView.postMessage(String(h));}}
  send(); setInterval(send,500);
})(); true;`;

interface Props {
  source: VideoSource;
}

const VideoEmbed = ({source}: Props) => {
  const {width, height: screenH} = useWindowDimensions();
  const [igHeight, setIgHeight] = useState<number | null>(null);

  const frame = useMemo(() => {
    if (source.kind === 'instagram') {
      // 릴스 영상(9:16) + 머리·꼬리 띠. 페이지가 실제 높이를 알려 주면 그 값으로 바꾼다.
      return {width, height: igHeight ?? Math.round(width * 1.25 + 160)};
    }
    if (source.vertical) {
      // 쇼츠를 화면 폭 그대로 세우면 한 화면을 넘는다 — 높이를 화면의 70% 로 묶고 폭을 줄인다.
      const h = Math.round(Math.min(screenH * 0.7, (width * 16) / 9));
      return {width: Math.round((h * 9) / 16), height: h};
    }
    return {width, height: Math.round((width * 9) / 16)};
  }, [source, width, screenH, igHeight]);

  const embedUrl =
    source.kind === 'instagram' ? `https://www.instagram.com/${source.path}/embed/` : null;

  const openExternally = () => {
    Linking.openURL(source.url).catch(() => {});
  };

  return (
    <View>
      <View style={[styles.stage, {height: frame.height}]}>
        <WebView
          style={{width: frame.width, height: frame.height, backgroundColor: '#000'}}
          source={
            source.kind === 'youtube'
              ? {html: youtubeHtml(source.id), baseUrl: EMBED_BASE_URL}
              : {uri: embedUrl!}
          }
          originWhitelist={['*']}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction
          scrollEnabled={false}
          bounces={false}
          setSupportMultipleWindows={false}
          injectedJavaScript={source.kind === 'instagram' ? REPORT_HEIGHT : undefined}
          onMessage={e => {
            const h = Number(e.nativeEvent.data);
            if (source.kind === 'instagram' && h > 100 && h < 3000) {
              setIgHeight(Math.round(h));
            }
          }}
          onShouldStartLoadWithRequest={req => {
            // iframe 안의 로드(플레이어 자체)는 그대로 둔다. 맨 위 프레임이 다른 곳으로 가려 하면 밖에서 연다.
            if (req.isTopFrame === false) {
              return true;
            }
            const u = req.url;
            if (u === 'about:blank' || u.startsWith(EMBED_BASE_URL) || (embedUrl && u.startsWith(embedUrl))) {
              return true;
            }
            Linking.openURL(u).catch(() => {});
            return false;
          }}
          accessibilityLabel={source.kind === 'youtube' ? '유튜브 영상' : '인스타그램 영상'}
        />
      </View>
      <TouchableOpacity
        onPress={openExternally}
        style={styles.openLink}
        accessibilityRole="link"
        hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
        <Text style={styles.openLinkText}>
          {source.kind === 'youtube' ? '유튜브에서 보기 ›' : '인스타그램에서 보기 ›'}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

export default VideoEmbed;

const styles = StyleSheet.create({
  stage: {width: '100%', alignItems: 'center', backgroundColor: '#000'},
  openLink: {
    alignSelf: 'flex-end',
    paddingHorizontal: widthPercentage(spacing.xl),
    paddingTop: heightPercentage(spacing.sm),
  },
  openLinkText: {
    fontFamily: fonts.medium,
    fontSize: fontPercentage(fontSize.xs),
    color: night.textFaint,
  },
});
