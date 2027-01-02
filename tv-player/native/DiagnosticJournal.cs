using System;
using System.IO;
using System.Text;

// Own synthetic test checkpoints only; no URLs, credentials, titles, or user data.
// Two small alternating records keep the last complete report if an SDK call
// blocks or the app is killed between a write and presentation of the result.
sealed class DiagnosticJournal
{
    readonly string folder; int slot;
    internal DiagnosticJournal(string folder){this.folder=folder;Directory.CreateDirectory(folder);}
    string PathFor(int i){return Path.Combine(folder,"range-probe-report-"+i+".txt");}
    internal void Write(string text)
    {
        try{
            if(text.Length>3200)text=text.Substring(0,3200);
            string record=DateTime.UtcNow.Ticks+"\n"+text+"\n--END--\n";
            var bytes=Encoding.UTF8.GetBytes(record);
            using(var f=new FileStream(PathFor(slot),FileMode.Create,FileAccess.Write,FileShare.Read)){f.Write(bytes,0,bytes.Length);f.Flush();}
            slot=1-slot;
        }catch{} // The same report also remains on screen if storage is unavailable.
    }
    internal string ReadLast()
    {
        long most=0;string saved="";for(int i=0;i<2;i++)try{
            string p=PathFor(i);if(!File.Exists(p)||new FileInfo(p).Length>8192)continue;
            string record=File.ReadAllText(p);int end=record.IndexOf('\n');long stamp;
            if(end<0||!record.EndsWith("\n--END--\n",StringComparison.Ordinal)||!long.TryParse(record.Substring(0,end),out stamp)||stamp<=most)continue;
            most=stamp;saved=record.Substring(end+1,record.Length-end-1-9);slot=1-i;
        }catch{}return saved;
    }
}
