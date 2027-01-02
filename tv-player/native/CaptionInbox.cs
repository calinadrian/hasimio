using System;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace Hasimio.StreamProof
{
    // Decoder subtitle callbacks arrive on an internal thread. Store only one
    // bounded cue; the TV timer consumes it against the media clock on the UI
    // thread. Retire a generation on seek, track change, stop or disposal.
    internal sealed class CaptionInbox
    {
        readonly object gate=new object();
        long epoch;
        string pending="",active="";
        uint duration;
        bool fresh;
        long expires;int lastPosition;
        internal long Reset()
        {
            lock(gate){epoch++;pending=active="";duration=0;fresh=false;expires=0;lastPosition=0;return epoch;}
        }
        internal void Offer(long source,string text,uint milliseconds)
        {
            lock(gate){
                if(source!=epoch)return;
                pending=milliseconds==0?"":Plain(text);
                duration=Math.Min(milliseconds,30000u);fresh=true;
            }
        }
        internal string At(int position)
        {
            lock(gate){
                if(position+500L<lastPosition)active="";
                lastPosition=position;
                if(fresh){
                    active=pending;pending="";fresh=false;expires=(long)position+duration;
                }
                if(position>=expires)active="";
                return active;
            }
        }
        internal static string Plain(string text)
        {
            if(String.IsNullOrEmpty(text))return "";
            var result=new StringBuilder(Math.Min(text.Length,240));
            int lines=1;
            for(int i=0;i<text.Length && result.Length<240 && i<960;i++){
                char c=text[i];
                if(c=='\r')continue;
                if(c=='\n'){
                    if(lines<3){result.Append(c);lines++;}else result.Append(' ');
                    continue;
                }
                if(c=='\t'){result.Append(' ');continue;}
                // Do not display embedded control or directional override codes.
                if(Char.IsControl(c) || c=='\u061c' || c=='\u200e' || c=='\u200f' ||
                    c>='\u202a'&&c<='\u202e' || c>='\u2066'&&c<='\u2069')continue;
                if(Char.IsHighSurrogate(c)){
                    if(result.Length<=238 && i+1<text.Length && Char.IsLowSurrogate(text[i+1])){result.Append(c);result.Append(text[++i]);}
                }else if(!Char.IsLowSurrogate(c))result.Append(c);
            }
            return result.ToString().Trim();
        }
    }

    internal static class SubtitleLanguages
    {
        // ISO 639-1 plus the common 639-2 spellings returned by some demuxers.
        static readonly Dictionary<string,string> Aliases=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase){
            {"eng","en"},{"ron","ro"},{"rum","ro"},{"fra","fr"},{"fre","fr"},{"deu","de"},{"ger","de"},
            {"spa","es"},{"ita","it"},{"por","pt"},{"nld","nl"},{"dut","nl"},{"pol","pl"},{"rus","ru"},
            {"ukr","uk"},{"jpn","ja"},{"kor","ko"},{"zho","zh"},{"chi","zh"},{"ara","ar"},{"heb","he"},
            {"tur","tr"},{"hun","hu"},{"ces","cs"},{"cze","cs"},{"slk","sk"},{"slo","sk"},{"ell","el"},
            {"gre","el"},{"bul","bg"},{"srp","sr"},{"hrv","hr"},{"swe","sv"},{"nor","no"},{"dan","da"},
            {"fin","fi"},{"hin","hi"},{"ben","bn"},{"tha","th"},{"vie","vi"},{"ind","id"},{"msa","ms"}
        };
        internal static string Normalize(string code)
        {
            if(String.IsNullOrEmpty(code))return "und";code=code.ToLowerInvariant();
            if(!OnlineVideoContext.ValidLanguage(code))return "und";
            var parts=code.Split('-');if(Aliases.TryGetValue(parts[0],out string alias))parts[0]=alias;
            return String.Join("-",parts);
        }
        internal static string Display(string code)
        {
            code=Normalize(code);if(code=="und")return "Unknown language";
            try{string name=CultureInfo.GetCultureInfo(code).EnglishName;if(!String.IsNullOrWhiteSpace(name)&&name.Length<=48)return name;}catch(CultureNotFoundException){}
            return code.ToUpperInvariant();
        }
        internal static string Label(string code,int index)
        {
            string suffix="Track "+(index+1).ToString(CultureInfo.InvariantCulture);
            if(code==null||code.Length<2||code.Length>3)return suffix;
            foreach(char c in code)if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')))return suffix;
            if(code.Equals("und",StringComparison.OrdinalIgnoreCase))return suffix;
            if(Aliases.TryGetValue(code,out var alias))code=alias;
            try{
                string name=CultureInfo.GetCultureInfo(code).EnglishName;
                if(!String.IsNullOrWhiteSpace(name) && name.Length<=48 && !name.Equals(code,StringComparison.OrdinalIgnoreCase))return name+"  ·  "+suffix;
            }catch(CultureNotFoundException){}
            return suffix;
        }
    }
}
