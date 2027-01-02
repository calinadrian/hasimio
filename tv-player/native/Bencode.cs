using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Collections.Generic;
using System.Globalization;
using System.Security.Cryptography;

namespace Hasimio.StreamProof
{
    // Bounded v1 metadata parser. No paths are ever opened or persisted.
    internal sealed class Bencode
    {
        readonly byte[] data;
        int nodes;
        public int At;
        public Bencode(byte[] bytes,int start=0){data=bytes;At=start;}
        static void Require(bool good){if(!good)throw new InvalidDataException();}
        long Number(byte end){
            int start=At;
            while(At<data.Length && data[At]!=end && At-start<20)At++;
            Require(At<data.Length && data[At]==end && At>start);
            string s=Encoding.ASCII.GetString(data,start,At++-start);
            long n=long.Parse(s,NumberStyles.AllowLeadingSign,CultureInfo.InvariantCulture);
            Require(s==n.ToString(CultureInfo.InvariantCulture));
            return n;
        }
        byte[] Bytes(){
            long size=Number(58);
            Require(size>=0 && size<=data.Length-At);
            var b=new byte[(int)size];Buffer.BlockCopy(data,At,b,0,b.Length);At+=b.Length;return b;
        }
        object Parse(int depth){
            Require(depth<=10 && ++nodes<=4096 && At<data.Length);
            byte c=data[At++];
            if(c==105)return Number(101);
            if(c==108){
                var items=new List<object>();
                while(At<data.Length && data[At]!=101)items.Add(Parse(depth+1));
                Require(At++<data.Length);return items;
            }
            if(c==100){
                var map=new Dictionary<string,object>(StringComparer.Ordinal);
                while(At<data.Length && data[At]!=101){
                    byte[] k=Bytes();Require(k.Length<=128);
                    map.Add(Encoding.ASCII.GetString(k),Parse(depth+1));
                }
                Require(At++<data.Length);return map;
            }
            At--;return Bytes();
        }
        public Dictionary<string,object> Map(){return (Dictionary<string,object>)Parse(0);}
        public long Offset,Length,Total;
        public int Piece;
        public byte[] Hashes;
        public string Mime;
        public static byte[] Digest(byte[] bytes,int n){
            using(var h=SHA1.Create())return h.ComputeHash(bytes,0,n);
        }
        public void ReadInfo(byte[] expected,int file){
            Require(data.Length<=524288 && Digest(data,data.Length).SequenceEqual(expected));
            var map=Map();
            Require(At==data.Length && !map.ContainsKey("meta version") && (!map.ContainsKey("private") || (long)map["private"]==0));
            Piece=checked((int)(long)map["piece length"]);
            Require(Piece>=16384 && Piece<=4194304 && (Piece&(Piece-1))==0);
            Hashes=(byte[])map["pieces"];
            var files=map.ContainsKey("files")?(List<object>)map["files"]:new List<object>{map};
            Require(files.Count>0 && files.Count<=256 && file>=-1 && file<files.Count);
            int matches=0;
            for(int i=0;i<files.Count;i++){
                var f=(Dictionary<string,object>)files[i];
                long len=(long)f["length"];Require(len>=0 && len<=64000000000L);
                string name=Encoding.UTF8.GetString((byte[])(map==f?map["name"]:((List<object>)f["path"]).Last()));
                string mime=name.EndsWith(".mp4",StringComparison.OrdinalIgnoreCase)?"video/mp4":
                    name.EndsWith(".webm",StringComparison.OrdinalIgnoreCase)?"video/webm":
                    name.EndsWith(".mkv",StringComparison.OrdinalIgnoreCase)?"video/x-matroska":null;
                if(mime!=null && (file<0 || file==i)){
                    Offset=Total;Length=len;Mime=mime;matches++;
                }
                Total=checked(Total+len);
            }
            // Never guess which episode to play from a pack.
            Require(matches==1 && Length>0 && Hashes.Length==20*((Total+Piece-1)/Piece));
        }
    }
}
